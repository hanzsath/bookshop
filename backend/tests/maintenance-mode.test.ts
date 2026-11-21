import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMaintenanceModeMiddleware } from '../src/middleware/maintenance-mode.js';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  isMaintenanceExempt,
  maintenancePublicStatus,
  maintenanceAuditChange,
  parseMaintenanceState,
} from '../src/modules/maintenance/maintenance-state.js';
import type { AuthRequest } from '../src/middleware/authenticate.js';
import { MaintenanceUpdateSchema } from '../src/modules/maintenance/routes.js';

function makeResponse() {
  let statusCode = 200;
  let body: unknown;
  const headers: Record<string, string> = {};
  const response = {
    headersSent: false,
    status(code: number) { statusCode = code; return response; },
    json(value: unknown) { body = value; return response; },
    setHeader(name: string, value: string) { headers[name.toLowerCase()] = value; return response; },
  };
  return { response, getStatus: () => statusCode, getBody: () => body, headers };
}

function request(path = '/api/sales', method = 'GET') {
  return { path, originalUrl: path, method, headers: { 'x-role': 'superadmin' } } as unknown as AuthRequest;
}

function nextRecorder() {
  let called = false;
  return { next: () => { called = true; }, called: () => called };
}

test('disabled maintenance leaves normal API requests untouched', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => null);
  const req = request();
  const res = makeResponse();
  const next = nextRecorder();
  await middleware(req, res.response as never, next.next);
  assert.equal(next.called(), true);
  assert.equal(res.getStatus(), 200);
});

test('enabled maintenance blocks authenticated normal users with stable no-store response', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
    (req, _res, next) => { req.user = { id: 'u1', username: 'ordinary', displayName: 'Ordinary', role: 'user' }; next(); });
  const req = request();
  const res = makeResponse();
  const next = nextRecorder();
  await middleware(req, res.response as never, next.next);
  assert.equal(next.called(), false);
  assert.equal(res.getStatus(), 503);
  assert.deepEqual(res.getBody(), {
    error: 'The system is temporarily unavailable for maintenance.',
    code: 'MAINTENANCE_MODE',
  });
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['retry-after'], '300');
});

test('enabled maintenance blocks admin and viewer reads and writes', async () => {
  for (const role of ['admin', 'viewer']) {
    for (const method of ['GET', 'POST']) {
      const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
        (req, _res, next) => { req.user = { id: role, username: role, displayName: role, role }; next(); });
      const res = makeResponse();
      const next = nextRecorder();
      await middleware(request('/api/sales', method), res.response as never, next.next);
      assert.equal(res.getStatus(), 503);
      assert.equal(next.called(), false);
    }
  }
});

test('superadmin sessions retain access during maintenance', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
    (req, _res, next) => { req.user = { id: 'root', username: 'root', displayName: 'Root', role: 'superadmin' }; next(); });
  const next = nextRecorder();
  await middleware(request(), makeResponse().response as never, next.next);
  assert.equal(next.called(), true);
});

test('forged role headers do not bypass session authentication', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
    (_req, res) => res.status(401).json({ error: 'Not authenticated' }));
  const res = makeResponse();
  const next = nextRecorder();
  await middleware(request(), res.response as never, next.next);
  assert.equal(next.called(), false);
  assert.equal(res.getStatus(), 401);
});

test('maintenance lookup failure fails closed for normal accounts', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => { throw new Error('db down'); },
    (req, _res, next) => { req.user = { id: 'u1', username: 'user', displayName: 'User', role: 'viewer' }; next(); });
  const res = makeResponse();
  const next = nextRecorder();
  await middleware(request(), res.response as never, next.next);
  assert.equal(res.getStatus(), 503);
  assert.deepEqual(res.getBody(), {
    error: 'Maintenance status is temporarily unavailable. Please retry shortly.',
    code: 'MAINTENANCE_STATUS_UNAVAILABLE',
  });
  assert.equal(res.headers['retry-after'], '30');
});

test('malformed persisted maintenance state does not silently turn maintenance off', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: 'yes' } }),
    (req, _res, next) => { req.user = { id: 'u1', username: 'user', displayName: 'User', role: 'user' }; next(); });
  const res = makeResponse();
  const next = nextRecorder();
  await middleware(request(), res.response as never, next.next);
  assert.equal(res.getStatus(), 503);
  assert.equal((res.getBody() as { code: string }).code, 'MAINTENANCE_STATUS_UNAVAILABLE');
});

test('superadmin can recover when the maintenance setting lookup fails', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => { throw new Error('db down'); },
    (req, _res, next) => { req.user = { id: 'root', username: 'root', displayName: 'Root', role: 'superadmin' }; next(); });
  const next = nextRecorder();
  await middleware(request(), makeResponse().response as never, next.next);
  assert.equal(next.called(), true);
});

test('health, auth, public status and the exact read-only n8n route are exempt only by method and path', () => {
  for (const [method, path] of [
    ['GET', '/health'], ['POST', '/auth/login'], ['POST', '/auth/logout'],
    ['GET', '/auth/me'], ['GET', '/maintenance/status'],
    ['GET', '/automation/stock/daily-report'],
  ]) assert.equal(isMaintenanceExempt(method, path), true);
  assert.equal(isMaintenanceExempt('POST', '/automation/stock/daily-report'), false);
  assert.equal(isMaintenanceExempt('GET', '/automation/other'), false);
  assert.equal(isMaintenanceExempt('POST', '/sales'), false);
});

test('public state excludes enabledBy, updatedAt and other administrator metadata', () => {
  const state = parseMaintenanceState({
    enabled: true, message: 'Please wait', enabledBy: 'private-user-id',
    enabledAt: '2026-11-21T10:00:00.000Z', updatedAt: '2026-11-21T10:01:00.000Z',
  });
  assert.deepEqual(maintenancePublicStatus(state), { enabled: true, message: 'Please wait' });
});

test('audit change retains actor, timestamp, and previous/new states for a setting change', () => {
  const previous = parseMaintenanceState({ enabled: false, message: 'Old', updatedAt: '2026-11-20T00:00:00.000Z' });
  const next = parseMaintenanceState({ enabled: true, message: 'New', enabledAt: '2026-11-21T00:00:00.000Z', enabledBy: 'actor-id', updatedAt: '2026-11-21T00:00:00.000Z' });
  assert.deepEqual(maintenanceAuditChange(previous, next), { previous, next });
});

test('enabling requires explicit confirmation and update schema rejects unknown fields', () => {
  assert.equal(MaintenanceUpdateSchema.safeParse({ enabled: true, message: 'Update' }).success, false);
  assert.equal(MaintenanceUpdateSchema.safeParse({ enabled: true, message: 'Update', confirmed: true }).success, true);
  assert.equal(MaintenanceUpdateSchema.safeParse({ enabled: false, message: 'Update' }).success, true);
  assert.equal(MaintenanceUpdateSchema.safeParse({ enabled: false, message: 'Update', companyId: 'x' }).success, false);
});

test('missing setting defaults to disabled while malformed persisted values fail closed', () => {
  assert.equal(parseMaintenanceState(undefined).enabled, false);
  assert.equal(parseMaintenanceState({ enabled: false }).message, DEFAULT_MAINTENANCE_MESSAGE);
  assert.throws(() => parseMaintenanceState({ enabled: 'true' }));
  assert.throws(() => parseMaintenanceState(null));
});

test('persisted setting can be parsed after module restart without process memory', () => {
  const persisted = { enabled: true, message: 'Upgrade in progress', enabledAt: '2026-11-21T00:00:00.000Z', enabledBy: 'admin-id', updatedAt: '2026-11-21T00:00:00.000Z' };
  assert.equal(parseMaintenanceState(JSON.parse(JSON.stringify(persisted))).enabled, true);
});

test('maintenance advisory lock returns a Prisma-supported scalar while remaining transaction-scoped', async () => {
  const source = await readFile(new URL('../src/modules/maintenance/routes.ts', import.meta.url), 'utf8');
  assert.match(source, /tx\.\$queryRaw`SELECT pg_advisory_xact_lock\(hashtext\('bookshop-global-maintenance'\)\)::text`/);
  assert.match(source, /const saved = await prisma\.\$transaction\(async \(tx\)/);
});

test('maintenance update audits and returns the state read from the persisted upsert row', async () => {
  const source = await readFile(new URL('../src/modules/maintenance/routes.ts', import.meta.url), 'utf8');
  assert.match(source, /const persisted = await tx\.appSetting\.upsert/);
  assert.match(source, /const savedState = parseMaintenanceState\(persisted\.value\)/);
  assert.match(source, /details: maintenanceAuditChange\(previous, savedState\)/);
  assert.match(source, /return savedState/);
});
