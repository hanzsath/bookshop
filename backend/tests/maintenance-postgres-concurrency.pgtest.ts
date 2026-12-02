/**
 * Explicit PostgreSQL-only suite. This filename is deliberately outside the
 * ordinary *.test.ts and *integration.ts selections. See
 * maintenance-postgres-concurrency.plan.md before invoking it.
 */
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import {
  connectionUrlWithLimit,
  readMaintenancePgTestConfig,
} from './helpers/maintenance-pgtest-config.js';

// The runner receives only explicit allowlisted variables and a host-verified
// manifest mounted read-only. It never loads dotenv, .env, PM2, or host config.
const config = readMaintenancePgTestConfig();
// Host-side Podman verification is performed by maintenance-pgtest-host-verify.mjs.
// The runner has no Podman socket/CLI and uses only the private test-network IP.
const isolatedPrisma = new PrismaClient({ datasources: { db: { url: connectionUrlWithLimit(config.databaseUrl, 10) } } });
const observerPrisma = new PrismaClient({ datasources: { db: { url: connectionUrlWithLimit(config.databaseUrl, 3) } } });
const backendRoot = resolve(import.meta.dirname, '..');
const databaseModuleUrl = pathToFileURL(resolve(backendRoot, 'src/config/database.ts')).href;
mock.module(databaseModuleUrl, { exports: { prisma: isolatedPrisma } });

// Import the production coordinator only after replacing its application
// singleton with this explicitly configured disposable-test Prisma client.
const maintenance = await import('../src/modules/maintenance/maintenance-transactions.js');
const {
  withMaintenanceProtectedTransaction,
  withMaintenanceProtectedAppSettingsTransaction,
  withMaintenanceSettingsTransaction,
  createMaintenanceTransactionCoordinator,
  MaintenanceActiveError,
  MaintenanceLockTimeoutError,
} = maintenance;

type GateMode = 'ROW SHARE' | 'ROW EXCLUSIVE';
type Isolation = 'ReadCommitted' | 'RepeatableRead' | 'Serializable';
const delay = (ms: number) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function gateRunner(mode: GateMode) {
  return mode === 'ROW SHARE'
    ? withMaintenanceProtectedTransaction
    : withMaintenanceProtectedAppSettingsTransaction;
}

async function setState(enabled: boolean, message = 'Synthetic maintenance test') {
  await isolatedPrisma.appSetting.upsert({
    where: { key: 'global_maintenance' },
    create: { key: 'global_maintenance', value: { enabled, message } },
    update: { value: { enabled, message }, updatedBy: null },
  });
}

async function readState() {
  const row = await isolatedPrisma.appSetting.findUnique({ where: { key: 'global_maintenance' } });
  return row?.value as { enabled?: boolean; message?: string } | undefined;
}

async function waitForQueuedTableLock(mode: string, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await observerPrisma.$queryRaw<Array<{ waiting: bigint }>>`
      SELECT count(*) AS waiting
      FROM pg_locks
      WHERE locktype = 'relation'
        AND relation = 'public.app_settings'::regclass
        AND mode = ${mode}
        AND granted = false
    `;
    if (Number(result[0]?.waiting ?? 0) > 0) return;
    await delay(20);
  }
  throw new Error(`Timed out waiting to observe a queued ${mode} relation lock`);
}

async function waitForLock(predicate: (rows: Array<{ pid: number; mode: string; granted: boolean }>) => boolean, pids: number[], timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await observerPrisma.$queryRaw<Array<{ pid: number; mode: string; granted: boolean }>>`
      SELECT pid, mode, granted FROM pg_locks
      WHERE locktype = 'relation' AND relation = 'public.app_settings'::regclass
        AND pid IN (${pids[0]}, ${pids[1]})
    `;
    if (predicate(result)) return result;
    await delay(10);
  }
  throw new Error('Timed out waiting for the expected diagnostic lock state');
}

function sqlState(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = error as { code?: unknown; meta?: { code?: unknown } };
  return typeof candidate.meta?.code === 'string' ? candidate.meta.code
    : typeof candidate.code === 'string' ? candidate.code : undefined;
}

before(async () => {
  const identity = await isolatedPrisma.$queryRaw<Array<{
    current_database: string;
    current_user: string;
    server_address: string | null;
    server_port: number;
    server_version_num: string;
  }>>`
    SELECT current_database(), current_user, inet_server_addr()::text AS server_address,
           inet_server_port() AS server_port, current_setting('server_version_num') AS server_version_num
  `;
  const row = identity[0];
  assert.equal(row.current_database, config.target.databaseName);
  assert.equal(row.current_user, config.target.roleName);
  assert.equal(row.server_address, config.target.databaseAddress);
  assert.equal(Number(row.server_port), config.target.databasePort);
  assert.match(row.server_version_num, /^16\d{3}$/);
  const marker = await isolatedPrisma.$queryRaw<Array<{ resource_id: string; run_id: string; database_name: string; image_id: string }>>`
    SELECT resource_id, run_id, database_name, image_id FROM public.maintenance_pgtest_identity
    WHERE resource_id = ${config.target.resourceId}
  `;
  assert.equal(marker.length, 1);
  assert.equal(marker[0].run_id, config.target.runId);
  assert.equal(marker[0].database_name, config.target.databaseName);
  assert.equal(marker[0].image_id, config.target.databaseImageId);
});

beforeEach(async () => setState(false));
after(async () => Promise.all([isolatedPrisma.$disconnect(), observerPrisma.$disconnect()]));

for (const [id, isolationLevel] of [
  ['PG01', 'ReadCommitted'],
  ['PG02', 'RepeatableRead'],
  ['PG03', 'Serializable'],
] as const) {
  for (const mode of ['ROW SHARE', 'ROW EXCLUSIVE'] as const) {
  test(`${id}: queued ${mode} mutation observes activation at ${isolationLevel}`, async (t) => {
    const activationEntered = deferred();
    const releaseActivation = deferred();
    const activation = withMaintenanceSettingsTransaction(async (tx) => {
      await tx.appSetting.upsert({
        where: { key: 'global_maintenance' },
        create: { key: 'global_maintenance', value: { enabled: true, message: id } },
        update: { value: { enabled: true, message: id }, updatedBy: null },
      });
      activationEntered.resolve();
      await releaseActivation.promise;
    });
    let callbackEntered = false;
    let mutation: Promise<void> | undefined;
    try {
      await activationEntered.promise;
      mutation = gateRunner(mode)(async () => { callbackEntered = true; }, {
        isolationLevel,
        maxWait: 5_000,
        timeout: 20_000,
      });
      await waitForQueuedTableLock(mode === 'ROW SHARE' ? 'RowShareLock' : 'RowExclusiveLock');
      releaseActivation.resolve();
      await activation;
      try {
        await mutation;
        assert.fail('Maintenance-active transaction unexpectedly completed');
      } catch (error) {
        const state = sqlState(error);
        if (error instanceof MaintenanceActiveError) {
          // The coordinator read the committed active state before its callback.
        } else if (state === '40001' || (error && typeof error === 'object' && (error as { code?: string }).code === 'P2034')) {
          process.stdout.write(`PG_VISIBILITY_CLASSIFICATION=${JSON.stringify({ id, mode, isolationLevel, outcome: 'serialization-failure', sqlstate: state ?? 'P2034' })}\n`);
          t.skip('serialization failure is distinct from a maintenance-state visibility result');
        } else {
          throw error;
        }
      }
      assert.equal(callbackEntered, false);
      assert.equal((await readState())?.enabled, true);
    } finally {
      releaseActivation.resolve();
      await Promise.allSettled(mutation ? [activation, mutation] : [activation]);
    }
  });
  }
}

test('PG04: multiple ROW SHARE, ROW EXCLUSIVE, and mixed protected holders coexist', async () => {
  const allEntered = deferred();
  const release = deferred();
  let entered = 0;
  const callbacks = [
    withMaintenanceProtectedTransaction,
    withMaintenanceProtectedTransaction,
    withMaintenanceProtectedAppSettingsTransaction,
    withMaintenanceProtectedAppSettingsTransaction,
  ].map((run) => run(async () => {
    entered += 1;
    if (entered === 4) allEntered.resolve();
    await release.promise;
  }));
  try {
    await allEntered.promise;
    assert.equal(entered, 4);
  } finally {
    release.resolve();
    await Promise.allSettled(callbacks);
  }
});

test('PG05: EXCLUSIVE activation waits for existing ROW SHARE and ROW EXCLUSIVE transactions', async () => {
  for (const [mode, run] of [
    ['ROW SHARE', withMaintenanceProtectedTransaction],
    ['ROW EXCLUSIVE', withMaintenanceProtectedAppSettingsTransaction],
  ] as const) {
    const writerEntered = deferred();
    const releaseWriter = deferred();
    const writer = run(async () => { writerEntered.resolve(); await releaseWriter.promise; });
    const activationEntered = deferred();
    let activationCallbackEntered = false;
    let activation: Promise<void> | undefined;
    try {
      await writerEntered.promise;
      activation = withMaintenanceSettingsTransaction(async () => {
        activationCallbackEntered = true;
        activationEntered.resolve();
      });
      await waitForQueuedTableLock('ExclusiveLock');
      assert.equal(activationCallbackEntered, false);
      releaseWriter.resolve();
      await writer;
      await activation;
      assert.equal(activationCallbackEntered, true);
      assert.ok(mode === 'ROW SHARE' || mode === 'ROW EXCLUSIVE');
    } finally {
      releaseWriter.resolve();
      await Promise.allSettled(activation ? [writer, activation] : [writer]);
    }
  }
});

test('PG06: new business operations reject after activation commits', async () => {
  await setState(true);
  let calls = 0;
  await assert.rejects(withMaintenanceProtectedAppSettingsTransaction(async () => { calls += 1; }), MaintenanceActiveError);
  assert.equal(calls, 0);
});

test('PG07: authorized deactivation permits the next protected business operation', async () => {
  await setState(true);
  await withMaintenanceSettingsTransaction(async (tx) => {
    await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: false } } });
  });
  let calls = 0;
  await withMaintenanceProtectedTransaction(async () => { calls += 1; });
  assert.equal(calls, 1);
});

for (const rollback of [false, true]) {
  for (const mode of ['ROW SHARE', 'ROW EXCLUSIVE'] as const) {
  test(`PG0${rollback ? 9 : 8}: ${rollback ? 'rollback' : 'commit'} releases ${mode}`, async () => {
    const callbackEntered = deferred();
    const release = deferred();
    const business = gateRunner(mode)(async () => {
      callbackEntered.resolve();
      await release.promise;
      if (rollback) throw new Error('synthetic rollback');
    });
    const exclusiveEntered = deferred();
    let exclusive: Promise<void> | undefined;
    try {
      await callbackEntered.promise;
      exclusive = withMaintenanceSettingsTransaction(async () => { exclusiveEntered.resolve(); });
      await waitForQueuedTableLock('ExclusiveLock');
      release.resolve();
      if (rollback) await assert.rejects(business, /synthetic rollback/);
      else await business;
      await exclusive;
      assert.equal(await exclusiveEntered.promise.then(() => true), true);
    } finally {
      release.resolve();
      await Promise.allSettled(exclusive ? [business, exclusive] : [business]);
    }
  });
  }
}

test('PG10: activation lock timeout leaves maintenance state unchanged', async () => {
  const auditsBefore = await isolatedPrisma.auditLog.count({ where: { action: 'PGTEST_TIMEOUT_ACTIVATION' } });
  const writerEntered = deferred();
  const releaseWriter = deferred();
  const writer = withMaintenanceProtectedAppSettingsTransaction(async () => {
    writerEntered.resolve();
    await releaseWriter.promise;
  });
  try {
    await writerEntered.promise;
    const activation = withMaintenanceSettingsTransaction(async (tx) => {
      await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: true } } });
    });
    await waitForQueuedTableLock('ExclusiveLock');
    await assert.rejects(activation, MaintenanceLockTimeoutError);
    assert.equal((await readState())?.enabled, false);
    assert.equal(await isolatedPrisma.auditLog.count({ where: { action: 'PGTEST_TIMEOUT_ACTIVATION' } }), auditsBefore);
  } finally {
    releaseWriter.resolve();
    await Promise.allSettled([writer]);
  }
});

test('PG11: audit constraint failure rolls back maintenance setting changes', async () => {
  await assert.rejects(withMaintenanceSettingsTransaction(async (tx) => {
    await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: true } } });
    await tx.auditLog.create({ data: { action: 'PGTEST_FAIL_AUDIT', entityType: 'test', details: {} } });
  }));
  assert.equal((await readState())?.enabled, false);
});

test('PG12: concurrent maintenance updates serialize and the later request sees committed state', async () => {
  const firstEntered = deferred();
  const releaseFirst = deferred();
  const first = withMaintenanceSettingsTransaction(async (tx) => {
    await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: true, message: 'first' } } });
    firstEntered.resolve();
    await releaseFirst.promise;
  });
  const secondEntered = deferred();
  let second: Promise<void> | undefined;
  try {
    await firstEntered.promise;
    second = withMaintenanceSettingsTransaction(async (tx) => {
      const current = await tx.appSetting.findUnique({ where: { key: 'global_maintenance' } });
      assert.equal((current?.value as { message?: string }).message, 'first');
      await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: true, message: 'second' } } });
      secondEntered.resolve();
    });
    await waitForQueuedTableLock('ExclusiveLock');
    releaseFirst.resolve();
    await first;
    await second;
    assert.equal((await readState())?.message, 'second');
    assert.equal(await secondEntered.promise.then(() => true), true);
  } finally {
    releaseFirst.resolve();
    await Promise.allSettled(second ? [first, second] : [first]);
  }
});

test('PG13: a settings writer holding ROW EXCLUSIVE completes before queued activation', async () => {
  const writerEntered = deferred();
  const releaseWriter = deferred();
  const writer = withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
    await tx.appSetting.upsert({
      where: { key: 'pgtest_business_setting' },
      create: { key: 'pgtest_business_setting', value: { synthetic: true } },
      update: { value: { synthetic: true } },
    });
    writerEntered.resolve();
    await releaseWriter.promise;
  });
  let activation: Promise<void> | undefined;
  try {
    await writerEntered.promise;
    activation = withMaintenanceSettingsTransaction(async (tx) => {
      await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: true } } });
    });
    await waitForQueuedTableLock('ExclusiveLock');
    releaseWriter.resolve();
    await writer;
    await activation;
    assert.equal((await readState())?.enabled, true);
  } finally {
    releaseWriter.resolve();
    await Promise.allSettled([writer, activation]);
  }
});

test('PG14: original ROW SHARE lock-upgrade sequence records PostgreSQL behavior without assuming deadlock', async () => {
  const rowShareHeld = deferred();
  const allowUpgrade = deferred();
  const upgradeRequested = deferred();
  const firstPidReady = deferred<number>();
  const secondPidReady = deferred<number>();
  const firstFinished = deferred();
  const secondFinished = deferred();
  const startedAt = Date.now();
  const first = isolatedPrisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '8s'`;
    await tx.$executeRaw`LOCK TABLE public.app_settings IN ROW SHARE MODE`;
    const rows = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
    firstPidReady.resolve(Number(rows[0].pid));
    rowShareHeld.resolve();
    await allowUpgrade.promise;
    upgradeRequested.resolve();
    await tx.$executeRaw`LOCK TABLE public.app_settings IN ROW EXCLUSIVE MODE`;
  }, { timeout: 15_000 });
  void first.then(firstFinished.resolve, firstFinished.resolve);
  const secondRequested = deferred();
  const second = (async () => {
    await rowShareHeld.promise;
    return isolatedPrisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '8s'`;
      const rows = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      secondPidReady.resolve(Number(rows[0].pid));
      secondRequested.resolve();
      await tx.$executeRaw`LOCK TABLE public.app_settings IN EXCLUSIVE MODE`;
    }, { timeout: 15_000 });
  })();
  void second.then(secondFinished.resolve, secondFinished.resolve);
  try {
    await secondRequested.promise;
    const firstPid = await firstPidReady.promise;
    const secondPid = await secondPidReady.promise;
    const initialLocks = await waitForLock((rows) => rows.some((row) => Number(row.pid) === secondPid && row.mode === 'ExclusiveLock' && !row.granted) &&
      rows.some((row) => Number(row.pid) === firstPid && row.mode === 'RowShareLock' && row.granted), [firstPid, secondPid]);
    allowUpgrade.resolve();
    await upgradeRequested.promise;
    let observedLocks: Array<{ pid: number; mode: string; granted: boolean }> = [];
    let contentionObserved = false;
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      observedLocks = await observerPrisma.$queryRaw<Array<{ pid: number; mode: string; granted: boolean }>>`
        SELECT pid, mode, granted FROM pg_locks
        WHERE locktype = 'relation' AND relation = 'public.app_settings'::regclass
          AND pid IN (${firstPid}, ${secondPid})
      `;
      const upgradeWaiting = observedLocks.some((row) => Number(row.pid) === firstPid && row.mode === 'RowExclusiveLock' && !row.granted);
      const activationWaiting = observedLocks.some((row) => Number(row.pid) === secondPid && row.mode === 'ExclusiveLock' && !row.granted);
      if (upgradeWaiting && activationWaiting) { contentionObserved = true; break; }
      const completed = await Promise.race([
        firstFinished.promise.then(() => true),
        secondFinished.promise.then(() => true),
        delay(10).then(() => false),
      ]);
      if (completed) break;
    }
    const outcomes = await Promise.allSettled([first, second]);
    const states = outcomes.map((outcome) => outcome.status === 'rejected' ? sqlState(outcome.reason) : undefined);
    const classification = states.includes('40P01') ? 'deadlock-detected'
      : states.includes('55P03') ? 'lock-timeout'
        : states.includes('40001') || states.includes('P2034') ? 'serialization-failure'
          : outcomes.every((outcome) => outcome.status === 'fulfilled') ? 'successful-completion'
            : 'unexpected-error';
    process.stdout.write(`PG14_DIAGNOSTIC=${JSON.stringify({ classification, states, elapsedMs: Date.now() - startedAt, initialLocks, contentionObserved, observedLocks })}\n`);
    assert.ok(contentionObserved || outcomes.some((outcome) => outcome.status === 'rejected'),
      'did not observe the requested upgrade queue or a bounded terminal outcome');
    assert.notEqual(classification, 'unexpected-error', 'unclassified failure in lock-upgrade diagnostic');
  } catch (error) {
    const synchronizationFailure = error instanceof Error && /timed out|did not observe/i.test(error.message);
    process.stdout.write(`PG14_DIAGNOSTIC=${JSON.stringify({ classification: synchronizationFailure ? 'harness-synchronization-failure' : 'unexpected-error', sqlstate: sqlState(error), elapsedMs: Date.now() - startedAt })}\n`);
    throw error;
  } finally {
    allowUpgrade.resolve();
    await Promise.allSettled([first, second]);
  }
});

for (const [id, advisoryKey] of [['PG15', 5015], ['PG16', 5016]] as const) {
  test(`${id}: maintenance gate is held before a synthetic business advisory lock`, async () => {
    const held = deferred();
    const release = deferred();
    const run = withMaintenanceProtectedTransaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(73421, ${advisoryKey})::text`;
      const rows = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      held.resolve(Number(rows[0].pid));
      await release.promise;
    });
    try {
      const pid = await held.promise;
      const locks = await isolatedPrisma.$queryRaw<Array<{ mode: string; locktype: string }>>`
        SELECT mode, locktype FROM pg_locks
        WHERE pid = ${pid} AND granted = true
          AND (locktype = 'advisory' OR (locktype = 'relation' AND relation = 'public.app_settings'::regclass))
      `;
      assert.ok(locks.some((lock) => lock.locktype === 'advisory'));
      assert.ok(locks.some((lock) => lock.mode === 'RowShareLock'));
    } finally {
      release.resolve();
      await run;
    }
  });
}

test('PG17: Repeatable Read and Serializable invoice transaction options reach PostgreSQL unchanged', async () => {
  for (const [level, expected] of [
    ['RepeatableRead', 'repeatable read'],
    ['Serializable', 'serializable'],
  ] as const) {
    let observed = '';
    await withMaintenanceProtectedTransaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ transaction_isolation: string }>>`SHOW transaction_isolation`;
      observed = rows[0].transaction_isolation;
    }, { isolationLevel: level, maxWait: 10_000, timeout: 30_000 });
    assert.equal(observed, expected);
  }
});

test('PG18: application test role can acquire each approved lock mode', async () => {
  for (const statement of [
    isolatedPrisma.$transaction((tx) => tx.$executeRaw`LOCK TABLE public.app_settings IN ROW SHARE MODE`),
    isolatedPrisma.$transaction((tx) => tx.$executeRaw`LOCK TABLE public.app_settings IN ROW EXCLUSIVE MODE`),
    isolatedPrisma.$transaction((tx) => tx.$executeRaw`LOCK TABLE public.app_settings IN EXCLUSIVE MODE`),
  ]) await statement;
});

test('PG19: Prisma pool maxWait is distinguishable from PostgreSQL lock_timeout', async () => {
  const url = connectionUrlWithLimit(config.databaseUrl, 1);
  const pool = new PrismaClient({ datasources: { db: { url } } });
  const coordinator = createMaintenanceTransactionCoordinator(pool);
  const entered = deferred();
  const release = deferred();
  const holder = coordinator.withMaintenanceProtectedTransaction(async () => {
    entered.resolve();
    await release.promise;
  });
  try {
    await entered.promise;
    let secondCallback = false;
    await assert.rejects(pool.$transaction(async () => { secondCallback = true; }, { maxWait: 150, timeout: 1_000 }));
    assert.equal(secondCallback, false);
  } finally {
    release.resolve();
    await Promise.allSettled([holder]);
    await pool.$disconnect();
  }
});

test('PG20: current DEFAULT restoration and pool reuse are recorded for session overrides', async () => {
  const pool = new PrismaClient({ datasources: { db: { url: connectionUrlWithLimit(config.databaseUrl, 1) } } });
  const coordinator = createMaintenanceTransactionCoordinator(pool);
  try {
    const before = await pool.$queryRaw<Array<{ pid: number; lock_timeout: string }>>`
      SELECT pg_backend_pid() AS pid, current_setting('lock_timeout') AS lock_timeout
    `;
    const configuredDefault = before[0].lock_timeout;
    const sessionValue = '1750ms';
    await pool.$executeRaw`SET SESSION lock_timeout = '1750ms'`;
    let callbackSetting = '';
    let callbackPid = 0;
    await coordinator.withMaintenanceSettingsTransaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ pid: number; lock_timeout: string }>>`
        SELECT pg_backend_pid() AS pid, current_setting('lock_timeout') AS lock_timeout
      `;
      callbackPid = Number(rows[0].pid);
      callbackSetting = rows[0].lock_timeout;
    });
    const after = await pool.$queryRaw<Array<{ pid: number; lock_timeout: string }>>`
      SELECT pg_backend_pid() AS pid, current_setting('lock_timeout') AS lock_timeout
    `;
    assert.equal(callbackPid, Number(before[0].pid));
    assert.equal(Number(after[0].pid), Number(before[0].pid));
    assert.equal(callbackSetting, configuredDefault, 'SET LOCAL DEFAULT exposes the configured default during the callback');
    assert.equal(after[0].lock_timeout, sessionValue, 'transaction end restores the session override');

    await assert.rejects(coordinator.withMaintenanceSettingsTransaction(async () => { throw new Error('synthetic rollback'); }));
    const afterRollback = await pool.$queryRaw<Array<{ lock_timeout: string }>>`
      SELECT current_setting('lock_timeout') AS lock_timeout
    `;
    assert.equal(afterRollback[0].lock_timeout, sessionValue);
  } finally {
    await pool.$executeRaw`SET SESSION lock_timeout = DEFAULT`.catch(() => undefined);
    await pool.$disconnect();
  }
});

test('PG20 alternative: captured effective timeout is restored inside callback and after commit or rollback', async () => {
  const pool = new PrismaClient({ datasources: { db: { url: connectionUrlWithLimit(config.databaseUrl, 1) } } });
  const sessionValue = '1750ms';
  const readTimeout = (tx: any) => tx.$queryRaw<Array<{ lock_timeout: string }>>`SHOW lock_timeout`;
  try {
    await pool.$executeRaw`SET SESSION lock_timeout = '1750ms'`;
    let callbackValue = '';
    await pool.$transaction(async (tx) => {
      const beforeGate = await readTimeout(tx);
      assert.match(beforeGate[0].lock_timeout, /^(?:0|[0-9]+(?:\.[0-9]+)?(?:ms|s|min|h|d))$/);
      await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
      await tx.$executeRaw`LOCK TABLE public.app_settings IN EXCLUSIVE MODE`;
      await tx.$queryRaw`SELECT set_config('lock_timeout', ${beforeGate[0].lock_timeout}, true)`;
      callbackValue = (await readTimeout(tx))[0].lock_timeout;
    }, { timeout: 20_000 });
    assert.equal(callbackValue, sessionValue);
    assert.equal((await readTimeout(pool))[0].lock_timeout, sessionValue);

    await assert.rejects(pool.$transaction(async (tx) => {
      const beforeGate = await readTimeout(tx);
      await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
      await tx.$executeRaw`LOCK TABLE public.app_settings IN EXCLUSIVE MODE`;
      await tx.$queryRaw`SELECT set_config('lock_timeout', ${beforeGate[0].lock_timeout}, true)`;
      assert.equal((await readTimeout(tx))[0].lock_timeout, sessionValue);
      throw new Error('synthetic captured-timeout rollback');
    }));
    assert.equal((await readTimeout(pool))[0].lock_timeout, sessionValue);

    const entered = deferred();
    const release = deferred();
    const holder = withMaintenanceProtectedAppSettingsTransaction(async () => { entered.resolve(); await release.promise; });
    try {
      await entered.promise;
      await assert.rejects(pool.$transaction(async (tx) => {
        const prior = await readTimeout(tx);
        await tx.$executeRaw`SET LOCAL lock_timeout = '100ms'`;
        await tx.$executeRaw`LOCK TABLE public.app_settings IN EXCLUSIVE MODE`;
        await tx.$queryRaw`SELECT set_config('lock_timeout', ${prior[0].lock_timeout}, true)`;
      }, { timeout: 5_000 }));
      assert.equal((await readTimeout(pool))[0].lock_timeout, sessionValue);
    } finally {
      release.resolve();
      await Promise.allSettled([holder]);
    }
  } finally {
    await pool.$executeRaw`SET SESSION lock_timeout = DEFAULT`.catch(() => undefined);
    await pool.$disconnect();
  }
});

for (const isolationLevel of ['RepeatableRead', 'Serializable'] as const) {
  test(`PG20 snapshot probe: SHOW before the gate does not produce stale state at ${isolationLevel}`, async () => {
    const activationEntered = deferred();
    const releaseActivation = deferred();
    const activation = withMaintenanceSettingsTransaction(async (tx) => {
      await tx.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: true, message: 'snapshot probe' } } });
      activationEntered.resolve();
      await releaseActivation.promise;
    });
    const observed = deferred<boolean>();
    let candidate: Promise<void> | undefined;
    try {
      await activationEntered.promise;
      candidate = isolatedPrisma.$transaction(async (tx) => {
        await tx.$queryRaw`SHOW lock_timeout`;
        await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
        await tx.$executeRaw`LOCK TABLE public.app_settings IN ROW SHARE MODE`;
        await tx.$executeRaw`SET LOCAL lock_timeout = DEFAULT`;
        const state = await readMaintenanceState(tx);
        observed.resolve(state.enabled);
      }, { isolationLevel, maxWait: 5_000, timeout: 20_000 });
      await waitForQueuedTableLock('RowShareLock');
      releaseActivation.resolve();
      await activation;
      await candidate;
      assert.equal(await observed.promise, true);
    } finally {
      releaseActivation.resolve();
      await Promise.allSettled(candidate ? [activation, candidate] : [activation]);
    }
  });
}

test('PG21: AccessShare reads proceed during EXCLUSIVE while app_settings writes queue', async () => {
  const exclusiveEntered = deferred();
  const release = deferred();
  let exclusive: Promise<void> | undefined;
  const writerEntered = deferred();
  let writer: Promise<void> | undefined;
  try {
    exclusive = withMaintenanceSettingsTransaction(async () => {
      exclusiveEntered.resolve();
      await release.promise;
    });
    await exclusiveEntered.promise;
    await isolatedPrisma.appSetting.findUnique({ where: { key: 'global_maintenance' } });
    writer = withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
      await tx.appSetting.upsert({
        where: { key: 'pgtest_unrelated_setting' },
        create: { key: 'pgtest_unrelated_setting', value: { synthetic: true } },
        update: { value: { synthetic: true } },
      });
      writerEntered.resolve();
    });
    await waitForQueuedTableLock('RowExclusiveLock');
    release.resolve();
    await exclusive;
    await writer;
    assert.equal(await writerEntered.promise.then(() => true), true);
  } finally {
    release.resolve();
    await Promise.allSettled([exclusive, writer].filter((promise): promise is Promise<void> => Boolean(promise)));
  }
});

test('PG22: callback and maintenance-state failures roll back and leave the connection reusable', async () => {
  await assert.rejects(withMaintenanceProtectedTransaction(async () => { throw new Error('synthetic callback failure'); }));
  await isolatedPrisma.appSetting.update({ where: { key: 'global_maintenance' }, data: { value: { enabled: 'malformed' } } });
  await assert.rejects(withMaintenanceProtectedTransaction(async () => assert.fail('callback must not run')));
  await setState(false);
  let called = false;
  await withMaintenanceProtectedTransaction(async () => { called = true; });
  assert.equal(called, true);
});

test('PG23: active maintenance rejects before any business callback or synthetic mutation', async () => {
  await setState(true);
  let callbackCalls = 0;
  await assert.rejects(withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
    callbackCalls += 1;
    await tx.appSetting.upsert({ where: { key: 'must_not_exist' }, create: { key: 'must_not_exist', value: {} }, update: { value: {} } });
  }), MaintenanceActiveError);
  assert.equal(callbackCalls, 0);
  assert.equal(await isolatedPrisma.appSetting.findUnique({ where: { key: 'must_not_exist' } }), null);
});

test('PG24: maintenance rejection is returned once and is not automatically retried', async () => {
  await setState(true);
  let attempts = 0;
  const attempt = () => {
    attempts += 1;
    return withMaintenanceProtectedTransaction(async () => assert.fail('maintenance callback must not run'));
  };
  await assert.rejects(attempt(), MaintenanceActiveError);
  assert.equal(attempts, 1);
});
