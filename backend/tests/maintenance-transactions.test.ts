import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  createMaintenanceTransactionCoordinator,
  MAINTENANCE_BUSINESS_GATE_SQL,
  MAINTENANCE_APP_SETTINGS_GATE_SQL,
  MAINTENANCE_SETTINGS_GATE_SQL,
  MaintenanceActiveError,
  MaintenanceLockTimeoutError,
} from '../src/modules/maintenance/maintenance-transactions.js';
import type { MaintenanceTransactionOptions } from '../src/modules/maintenance/maintenance-transactions.js';

type FakeSetting = { value: unknown } | null;

function setup(setting: FakeSetting = { value: { enabled: false } }) {
  const calls: string[] = [];
  let settingRead: () => Promise<FakeSetting> = async () => setting;
  let rawFailure: (sql: string) => unknown = () => undefined;
  const tx = {
    $executeRaw: async (strings: TemplateStringsArray) => {
      const sql = strings.join('').replace(/\s+/g, ' ').trim();
      calls.push(sql);
      const failure = rawFailure(sql);
      if (failure) throw failure;
      return 0;
    },
    appSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => {
        calls.push(`READ setting:${where.key}`);
        return settingRead();
      },
    },
  };
  let transactionCount = 0;
  let seenOptions: MaintenanceTransactionOptions | undefined;
  const host = {
    $transaction: async <T>(callback: (transaction: typeof tx) => Promise<T>, options?: MaintenanceTransactionOptions) => {
      transactionCount += 1;
      seenOptions = options;
      calls.push('BEGIN callback transaction');
      return callback(tx);
    },
  };
  const coordinator = createMaintenanceTransactionCoordinator(host as unknown as PrismaClient);
  return {
    ...coordinator,
    calls,
    tx,
    setRead: (reader: () => Promise<FakeSetting>) => { settingRead = reader; },
    setRawFailure: (failure: (sql: string) => unknown) => { rawFailure = failure; },
    transactionCount: () => transactionCount,
    options: () => seenOptions,
  };
}

test('business coordinator gates first and uses the same transaction client for state and callback', async () => {
  const f = setup();
  let callbackTx: unknown;
  const result = await f.withMaintenanceProtectedTransaction(async (tx) => {
    callbackTx = tx;
    f.calls.push('CALLBACK');
    return 42;
  });
  assert.equal(result, 42);
  assert.equal(callbackTx, f.tx);
  assert.equal(f.transactionCount(), 1);
  assert.deepEqual(f.calls, [
    'BEGIN callback transaction', MAINTENANCE_BUSINESS_GATE_SQL,
    'READ setting:global_maintenance', 'CALLBACK',
  ]);
});

test('enabled maintenance rejects the business callback, including an expired ETA state', async () => {
  const f = setup({ value: { enabled: true, estimatedEndAt: '2000-01-01T00:00:00.000Z' } });
  let called = false;
  await assert.rejects(
    f.withMaintenanceProtectedTransaction(async () => { called = true; }),
    MaintenanceActiveError,
  );
  assert.equal(called, false);
  assert.equal(f.calls.at(-1), 'READ setting:global_maintenance');
});

test('business gate and state read failures stop before callback and are not retried', async () => {
  const gate = setup();
  const gateError = Object.assign(new Error('raw query failed'), { code: 'P2010', meta: { code: '42501' } });
  gate.setRawFailure((sql) => sql === MAINTENANCE_BUSINESS_GATE_SQL ? gateError : undefined);
  let gateCallback = 0;
  await assert.rejects(gate.withMaintenanceProtectedTransaction(async () => { gateCallback += 1; }), (e) => e === gateError);
  assert.equal(gateCallback, 0);
  assert.equal(gate.transactionCount(), 1);

  const read = setup();
  const readError = new Error('setting read failed');
  read.setRead(async () => { throw readError; });
  let readCallback = 0;
  await assert.rejects(read.withMaintenanceProtectedTransaction(async () => { readCallback += 1; }), (e) => e === readError);
  assert.equal(readCallback, 0);
  assert.equal(read.transactionCount(), 1);
});

test('business transaction options and callback errors are preserved without retries', async () => {
  const f = setup();
  const options: MaintenanceTransactionOptions = {
    maxWait: 10_000,
    timeout: 30_000,
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  };
  const callbackError = new Error('business failure');
  await assert.rejects(f.withMaintenanceProtectedTransaction(async () => { throw callbackError; }, options), (e) => e === callbackError);
  assert.equal(f.options(), options);
  assert.equal(f.transactionCount(), 1);
  assert.equal(f.calls.at(-1), 'READ setting:global_maintenance');
});

test('business coordinator leaves Prisma defaults untouched when no options are supplied', async () => {
  const f = setup();
  await f.withMaintenanceProtectedTransaction(async () => 'ok');
  assert.equal(f.options(), undefined);
});

test('app_settings writer coordinator uses fixed ROW EXCLUSIVE gate before state and callback', async () => {
  const f = setup();
  let callbackTx: unknown;
  const result = await f.withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
    callbackTx = tx;
    f.calls.push('APP SETTINGS CALLBACK');
    return 'saved';
  });
  assert.equal(result, 'saved');
  assert.equal(callbackTx, f.tx);
  assert.deepEqual(f.calls, [
    'BEGIN callback transaction', MAINTENANCE_APP_SETTINGS_GATE_SQL,
    'READ setting:global_maintenance', 'APP SETTINGS CALLBACK',
  ]);
  assert.equal(f.transactionCount(), 1);
});

test('app_settings writer coordinator preserves transaction options without mutation', async () => {
  const f = setup();
  const options: MaintenanceTransactionOptions = {
    maxWait: 9_000,
    timeout: 27_000,
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  };
  const original = { ...options };
  await f.withMaintenanceProtectedAppSettingsTransaction(async () => 'ok', options);
  assert.deepEqual(f.options(), original);
  assert.deepEqual(options, original);
});

test('ROW SHARE and ROW EXCLUSIVE business gates both reject active maintenance before callback', async () => {
  for (const gate of [MAINTENANCE_BUSINESS_GATE_SQL, MAINTENANCE_APP_SETTINGS_GATE_SQL]) {
    const f = setup({ value: { enabled: true } });
    let called = false;
    const run = gate === MAINTENANCE_BUSINESS_GATE_SQL
      ? f.withMaintenanceProtectedTransaction
      : f.withMaintenanceProtectedAppSettingsTransaction;
    await assert.rejects(run(async () => { called = true; }), MaintenanceActiveError);
    assert.equal(called, false);
    assert.equal(f.calls[1], gate);
    assert.equal(f.transactionCount(), 1);
  }
});

test('ROW EXCLUSIVE gate and maintenance read failures stop settings callback without retries', async () => {
  const gate = setup();
  const gateError = Object.assign(new Error('raw query failed'), { code: 'P2010', meta: { code: '42501' } });
  gate.setRawFailure((sql) => sql === MAINTENANCE_APP_SETTINGS_GATE_SQL ? gateError : undefined);
  let gateCallback = 0;
  await assert.rejects(
    gate.withMaintenanceProtectedAppSettingsTransaction(async () => { gateCallback += 1; }),
    (error) => error === gateError,
  );
  assert.equal(gateCallback, 0);
  assert.equal(gate.transactionCount(), 1);

  const read = setup();
  const readError = new Error('maintenance read failed');
  read.setRead(async () => { throw readError; });
  let readCallback = 0;
  await assert.rejects(
    read.withMaintenanceProtectedAppSettingsTransaction(async () => { readCallback += 1; }),
    (error) => error === readError,
  );
  assert.equal(readCallback, 0);
  assert.equal(read.transactionCount(), 1);
});

test('business coordinator preserves Read Committed, Repeatable Read and Serializable options', async () => {
  for (const isolationLevel of [
    Prisma.TransactionIsolationLevel.ReadCommitted,
    Prisma.TransactionIsolationLevel.RepeatableRead,
    Prisma.TransactionIsolationLevel.Serializable,
  ]) {
    const f = setup();
    const options = { isolationLevel, maxWait: 10_000, timeout: 30_000 };
    await f.withMaintenanceProtectedTransaction(async () => true, options);
    assert.deepEqual(f.options(), options);
  }
});

test('exclusive settings coordinator locks before callback and permits active maintenance', async () => {
  const f = setup({ value: { enabled: true } });
  let callbackTx: unknown;
  const result = await f.withMaintenanceSettingsTransaction(async (tx) => {
    callbackTx = tx;
    f.calls.push('SETTINGS CALLBACK');
    return 'saved';
  });
  assert.equal(result, 'saved');
  assert.equal(callbackTx, f.tx);
  assert.deepEqual(f.calls, [
    'BEGIN callback transaction', "SET LOCAL lock_timeout = '10s'",
    MAINTENANCE_SETTINGS_GATE_SQL, 'SET LOCAL lock_timeout = DEFAULT', 'SETTINGS CALLBACK',
  ]);
  assert.equal(f.options()?.timeout, 30_000);
});

test('exclusive coordinator preserves supplied options without mutating them', async () => {
  const f = setup();
  const options: MaintenanceTransactionOptions = {
    maxWait: 10_000,
    timeout: 30_000,
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  };
  const original = { ...options };
  await f.withMaintenanceSettingsTransaction(async () => 'ok', options);
  assert.deepEqual(options, original);
  assert.deepEqual(f.options(), { ...options });
});

test('exclusive gate classifies only Prisma raw-query PostgreSQL lock timeout metadata', async () => {
  const f = setup();
  const lockTimeout = Object.assign(new Error('database error'), { code: 'P2010', meta: { code: '55P03' } });
  f.setRawFailure((sql) => sql === MAINTENANCE_SETTINGS_GATE_SQL ? lockTimeout : undefined);
  let called = false;
  await assert.rejects(
    f.withMaintenanceSettingsTransaction(async () => { called = true; }),
    (error: unknown) => error instanceof MaintenanceLockTimeoutError && error.cause === lockTimeout,
  );
  assert.equal(called, false);
  assert.equal(f.transactionCount(), 1);
});

test('unknown raw query errors and transaction/callback errors retain their identity', async () => {
  const raw = setup();
  const unknown = Object.assign(new Error('not a lock timeout'), { code: 'P2010', meta: { code: '40001' } });
  raw.setRawFailure((sql) => sql === MAINTENANCE_SETTINGS_GATE_SQL ? unknown : undefined);
  await assert.rejects(raw.withMaintenanceSettingsTransaction(async () => 'unused'), (error) => error === unknown);

  const callback = setup();
  const callbackError = new Error('settings callback failed');
  await assert.rejects(callback.withMaintenanceSettingsTransaction(async () => { throw callbackError; }), (error) => error === callbackError);
});

test('settings coordinator rejects insufficient timeout before opening a transaction', async () => {
  const f = setup();
  await assert.rejects(f.withMaintenanceSettingsTransaction(async () => true, { timeout: 10_000 }), RangeError);
  assert.equal(f.transactionCount(), 0);
});

test('fixed gate SQL contains no caller-controlled identifiers and uses transaction table locks only', () => {
  assert.equal(MAINTENANCE_BUSINESS_GATE_SQL, 'LOCK TABLE public.app_settings IN ROW SHARE MODE');
  assert.equal(MAINTENANCE_APP_SETTINGS_GATE_SQL, 'LOCK TABLE public.app_settings IN ROW EXCLUSIVE MODE');
  assert.equal(MAINTENANCE_SETTINGS_GATE_SQL, 'LOCK TABLE public.app_settings IN EXCLUSIVE MODE');
  assert.doesNotMatch(`${MAINTENANCE_BUSINESS_GATE_SQL} ${MAINTENANCE_APP_SETTINGS_GATE_SQL} ${MAINTENANCE_SETTINGS_GATE_SQL}`, /pg_advisory_lock\s*\(/i);
});
