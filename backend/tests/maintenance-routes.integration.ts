import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { createServer } from 'node:http';
import express from 'express';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const backend = resolve(import.meta.dirname, '..');
const databaseUrl = pathToFileURL(resolve(backend, 'src/config/database.ts')).href;
const authUrl = pathToFileURL(resolve(backend, 'src/middleware/authenticate.ts')).href;
const roleUrl = pathToFileURL(resolve(backend, 'src/middleware/authorize-role.ts')).href;

let stored: Record<string, unknown> | null = null;
let failAudit = false;
let rawFailure: unknown = null;
const events: string[] = [];
const db: Record<string, any> = {
  appSetting: {
    async findUnique({ where }: any) {
      events.push(`read:${where.key}`);
      return where.key === 'global_maintenance' && stored ? { value: structuredClone(stored) } : null;
    },
    async upsert(args: any) {
      events.push('upsert:global_maintenance');
      stored = structuredClone(args.update.value ?? args.create.value);
      return { value: structuredClone(stored) };
    },
  },
  user: { count: async () => 1 },
  auditLog: {
    async create() {
      events.push('audit:create');
      if (failAudit) throw new Error('synthetic audit failure');
      return { id: 'synthetic-audit' };
    },
  },
  async $executeRaw(strings: TemplateStringsArray) {
    const sql = strings.join('').replace(/\s+/g, ' ').trim();
    events.push(sql);
    if (sql.includes('LOCK TABLE') && rawFailure) throw rawFailure;
    return 1;
  },
  async $transaction(operation: (tx: unknown) => Promise<unknown>, options?: unknown) {
    events.push(`transaction:${JSON.stringify(options ?? {})}`);
    const before = stored ? structuredClone(stored) : null;
    try {
      return await operation(db);
    } catch (error) {
      stored = before;
      throw error;
    }
  },
};

mock.module(databaseUrl, { exports: { prisma: db } });
mock.module(authUrl, { exports: {
  authenticate: (req: any, res: any, next: any) => {
    const role = req.get('x-test-role') ?? 'superadmin';
    req.user = { id: 'synthetic-actor', username: 'synthetic', displayName: 'Synthetic', role };
    next();
  },
  AuthRequest: class {},
} });
mock.module(roleUrl, { exports: {
  authorizeRole: (...roles: string[]) => (req: any, res: any, next: any) =>
    roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'Forbidden' }),
} });

const [maintenance, errorHandler] = await Promise.all([
  import('../src/modules/maintenance/routes.ts'),
  import('../src/middleware/error-handler.ts'),
]);
const app = express();
app.use(express.json());
app.use('/api/maintenance', maintenance.default);
app.use(errorHandler.errorHandler);
const server = createServer(app);
await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Maintenance mock HTTP server failed to bind');
const baseUrl = `http://127.0.0.1:${address.port}/api/maintenance`;

async function call(method: string, path: string, body?: unknown, role = 'superadmin') {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-role': role },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('maintenance settings use exclusive coordination and preserve server-authoritative duration semantics', async () => {
  try {
    stored = null;
    events.length = 0;
    const initial = await call('GET', '/status');
    const initialBody = await initial.json() as any;
    assert.equal(initial.status, 200);
    assert.equal(initialBody.enabled, false);
    assert.equal(initialBody.estimatedEndAt, null);
    assert.equal(initial.headers.get('cache-control'), 'no-store');
    assert.ok(Number.isFinite(Date.parse(initialBody.serverTime)));
    assert.equal('enabledBy' in initialBody, false);

    const badPayloads = [4, 1441, -1, 0, 5.5, '15', null, {}, []];
    for (const durationMinutes of badPayloads) {
      const response = await call('PUT', '/settings', { enabled: true, message: 'Synthetic', confirmed: true, durationMinutes });
      assert.equal(response.status, 400);
    }
    assert.equal(events.some((entry) => entry.includes('LOCK TABLE')), false);

    const denied = await call('PUT', '/settings', { enabled: true, message: 'Synthetic', confirmed: true }, 'admin');
    assert.equal(denied.status, 403);

    events.length = 0;
    const enabled = await call('PUT', '/settings', { enabled: true, message: 'Scheduled synthetic maintenance', confirmed: true, durationMinutes: 15 });
    const enabledBody = await enabled.json() as any;
    assert.equal(enabled.status, 200);
    assert.equal(Date.parse(enabledBody.estimatedEndAt) - Date.parse(enabledBody.enabledAt), 15 * 60_000);
    assert.equal(enabledBody.enabledBy, undefined);
    assert.deepEqual(events.filter((entry) => entry.includes('LOCK TABLE')), [
      'LOCK TABLE public.app_settings IN EXCLUSIVE MODE',
    ]);
    const lockIndex = events.indexOf('LOCK TABLE public.app_settings IN EXCLUSIVE MODE');
    assert.ok(lockIndex >= 0 && events.indexOf('read:global_maintenance') > lockIndex);
    assert.ok(events.indexOf('upsert:global_maintenance') < events.indexOf('audit:create'));
    assert.ok(events.indexOf('audit:create') > events.indexOf('LOCK TABLE public.app_settings IN EXCLUSIVE MODE'));

    const periodStart = enabledBody.enabledAt;
    const periodEnd = enabledBody.estimatedEndAt;
    const messageOnly = await call('PUT', '/settings', { enabled: true, message: 'Still working', confirmed: true });
    const messageBody = await messageOnly.json() as any;
    assert.equal(messageBody.enabledAt, periodStart);
    assert.equal(messageBody.estimatedEndAt, periodEnd);

    const extended = await call('PUT', '/settings', { enabled: true, message: 'Extended', confirmed: true, durationMinutes: 30 });
    const extendedBody = await extended.json() as any;
    assert.equal(extendedBody.enabledAt, periodStart);
    assert.equal(Date.parse(extendedBody.estimatedEndAt) - Date.parse(extendedBody.updatedAt), 30 * 60_000);

    const repeated = await call('PUT', '/settings', { enabled: true, message: 'Extended again', confirmed: true });
    const repeatedBody = await repeated.json() as any;
    assert.equal(repeatedBody.enabledAt, periodStart);
    assert.equal(repeatedBody.estimatedEndAt, extendedBody.estimatedEndAt);

    stored!.estimatedEndAt = '2000-01-01T00:00:00.000Z';
    const writesBeforeExpiredRead = events.filter((entry) => entry === 'upsert:global_maintenance').length;
    const expired = await call('GET', '/status');
    const expiredBody = await expired.json() as any;
    assert.equal(expiredBody.enabled, true);
    assert.equal(expiredBody.estimatedEndAt, '2000-01-01T00:00:00.000Z');
    assert.equal(stored!.enabled, true, 'ETA expiry does not disable maintenance');
    assert.equal(events.filter((entry) => entry === 'upsert:global_maintenance').length, writesBeforeExpiredRead);

    const disabled = await call('PUT', '/settings', { enabled: false, message: 'Done' });
    const disabledBody = await disabled.json() as any;
    assert.equal(disabledBody.enabled, false);
    assert.equal(disabledBody.estimatedEndAt, null);

    await new Promise((resolveDelay) => setTimeout(resolveDelay, 2));
    const reenabled = await call('PUT', '/settings', { enabled: true, message: 'New period', confirmed: true, durationMinutes: 5 });
    const reenabledBody = await reenabled.json() as any;
    assert.equal(reenabledBody.enabled, true);
    assert.notEqual(reenabledBody.enabledAt, periodStart);
    assert.equal(Date.parse(reenabledBody.estimatedEndAt) - Date.parse(reenabledBody.enabledAt), 5 * 60_000);

    const disabledAgain = await call('PUT', '/settings', { enabled: false, message: 'Done again' });
    assert.equal(disabledAgain.status, 200);
    const reenabledWithoutEstimate = await call('PUT', '/settings', { enabled: true, message: 'No estimate', confirmed: true });
    const noEstimateBody = await reenabledWithoutEstimate.json() as any;
    assert.equal(noEstimateBody.enabled, true);
    assert.equal(noEstimateBody.estimatedEndAt, null);

    stored = { enabled: true, message: 'Legacy record', enabledAt: '2026-11-26T17:00:00.000Z', enabledBy: 'private', updatedAt: '2026-11-26T17:01:00.000Z' };
    const legacy = await call('GET', '/settings');
    const legacyBody = await legacy.json() as any;
    assert.equal(legacyBody.estimatedEndAt, null);
    assert.equal('enabledBy' in legacyBody, false);
    const malformedPublic = await call('GET', '/status');
    assert.equal((await malformedPublic.json() as any).estimatedEndAt, null);

    const beforeTimeout = structuredClone(stored);
    rawFailure = Object.assign(new Error('internal SQL detail'), { code: 'P2010', meta: { code: '55P03' } });
    const timeout = await call('PUT', '/settings', { enabled: false, message: 'Disable' });
    const timeoutBody = await timeout.json() as any;
    assert.equal(timeout.status, 503);
    assert.equal(timeoutBody.code, 'MAINTENANCE_LOCK_TIMEOUT');
    assert.equal(JSON.stringify(timeoutBody).includes('internal SQL detail'), false);
    assert.deepEqual(stored, beforeTimeout);
    rawFailure = null;

    failAudit = true;
    const auditFailure = await call('PUT', '/settings', { enabled: false, message: 'Disable' });
    assert.equal(auditFailure.status, 500);
    assert.deepEqual(stored, beforeTimeout);
    failAudit = false;
  } finally {
    rawFailure = null;
    failAudit = false;
    await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  }
});
