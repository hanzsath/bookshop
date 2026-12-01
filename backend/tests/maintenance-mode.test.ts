import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { readFile } from 'node:fs/promises';
import { createMaintenanceModeMiddleware } from '../src/middleware/maintenance-mode.js';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  isMaintenanceExempt,
  maintenancePublicStatus,
  maintenanceAuditChange,
  isMaintenanceSuperadminReadAllowed,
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

test('superadmin sessions retain inspection access but ordinary business writes are blocked', async () => {
  const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
    (req, _res, next) => { req.user = { id: 'root', username: 'root', displayName: 'Root', role: 'superadmin' }; next(); });
  const readNext = nextRecorder();
  await middleware(request('/api/sales', 'GET'), makeResponse().response as never, readNext.next);
  assert.equal(readNext.called(), true);

  for (const [method, path] of [
    ['POST', '/api/sales'], ['PATCH', '/api/sales/sale-id'], ['POST', '/api/settings/logo'],
    ['DELETE', '/api/settings/logo'], ['PATCH', '/api/settings/business'],
  ]) {
    const response = makeResponse();
    const next = nextRecorder();
    await middleware(request(path, method), response.response as never, next.next);
    assert.equal(next.called(), false, `${method} ${path}`);
    assert.equal(response.getStatus(), 503);
  }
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
    ['GET', '/maintenance/settings'], ['PUT', '/maintenance/settings'],
    ['GET', '/automation/stock/daily-report'],
    ['GET', '/automation/reports/stock'], ['GET', '/automation/reports/stock-distribution'],
    ['GET', '/automation/reports/stock-additions'], ['GET', '/automation/reports/stock-valuation'],
    ['GET', '/automation/reports/digest'],
    ['GET', '/automation/reports/stock/pdf'], ['GET', '/automation/reports/stock-distribution/pdf'],
    ['GET', '/automation/reports/stock-additions/pdf'], ['GET', '/automation/reports/stock-valuation/pdf'],
  ]) assert.equal(isMaintenanceExempt(method, path), true);
  assert.equal(isMaintenanceExempt('POST', '/automation/stock/daily-report'), false);
  assert.equal(isMaintenanceExempt('POST', '/automation/reports/stock'), false);
  assert.equal(isMaintenanceExempt('GET', '/automation/other'), false);
  assert.equal(isMaintenanceExempt('POST', '/sales'), false);
});

test('superadmin maintenance read exceptions are exact by method and route', () => {
  for (const [method, path] of [
    ['GET', '/dashboard/operational'], ['GET', '/sales/abc'],
    ['GET', '/reports/profit'], ['GET', '/other-invoices/abc/pdf'],
    ['POST', '/exports/company-sales/preview'], ['POST', '/items/export/pdf'],
  ]) assert.equal(isMaintenanceSuperadminReadAllowed(method, path), true, `${method} ${path}`);
  for (const [method, path] of [
    ['POST', '/sales'], ['PATCH', '/items/abc'], ['DELETE', '/settings/logo'],
    ['POST', '/settings/logo'], ['POST', '/exports/not-reviewed'],
    ['GET', '/sales/abc/unreviewed'], ['GET', '/settings/business/extra'],
  ]) assert.equal(isMaintenanceSuperadminReadAllowed(method, path), false, `${method} ${path}`);
});

test('logo write requests pass through maintenance denial before the Multer route middleware', async () => {
  for (const method of ['POST', 'DELETE']) {
    const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
      (req, _res, next) => { req.user = { id: 'root', username: 'root', displayName: 'Root', role: 'superadmin' }; next(); });
    const response = makeResponse();
    const next = nextRecorder();
    await middleware(request('/api/settings/logo', method), response.response as never, next.next);
    assert.equal(response.getStatus(), 503);
    assert.equal(next.called(), false);
  }
  const appSource = await readFile(new URL('../src/app.ts', import.meta.url), 'utf8');
  const middlewareIndex = appSource.indexOf('app.use(createMaintenanceModeMiddleware');
  const settingsMountIndex = appSource.indexOf("app.use('/api/settings', settingRoutes)");
  assert.ok(middlewareIndex >= 0 && settingsMountIndex > middlewareIndex);
  const logoSource = await readFile(new URL('../src/modules/settings/logo-routes.ts', import.meta.url), 'utf8');
  assert.match(logoSource, /router\.post\([\s\S]*?authorize\('settings:edit'\),\s*handleLogoUpload/);
});

test('API prefix matching follows Express case-insensitive routing without widening path boundaries', async () => {
  for (const path of ['/API/sales', '/Api/sales', '/aPi/sales', '/api/SALES']) {
    let reads = 0;
    const middleware = createMaintenanceModeMiddleware(async () => {
      reads += 1;
      return { value: { enabled: true } };
    }, (req, _res, next) => {
      req.user = { id: 'user', username: 'user', displayName: 'User', role: 'user' };
      next();
    });
    const response = makeResponse();
    const next = nextRecorder();
    await middleware(request(path, 'POST'), response.response as never, next.next);
    assert.equal(reads, 1, `${path} must be checked against maintenance state`);
    assert.equal(response.getStatus(), 503, `${path} must be blocked`);
    assert.equal((response.getBody() as { code: string }).code, 'MAINTENANCE_MODE');
    assert.equal(next.called(), false);
  }

  for (const role of ['admin', 'user', 'viewer']) {
    const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
      (req, _res, next) => {
        req.user = { id: role, username: role, displayName: role, role };
        next();
      });
    const response = makeResponse();
    const next = nextRecorder();
    await middleware(request('/API/SALES', 'GET'), response.response as never, next.next);
    assert.equal(response.getStatus(), 503, `${role} remains blocked`);
    assert.equal(next.called(), false);
  }

  const disabledMiddleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: false } }));
  const disabledNext = nextRecorder();
  await disabledMiddleware(request('/API/SALES', 'GET'), makeResponse().response as never, disabledNext.next);
  assert.equal(disabledNext.called(), true, 'case-varied API routes keep working while maintenance is disabled');

  const superadminRead = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
    (req, _res, next) => {
      req.user = { id: 'root', username: 'root', displayName: 'Root', role: 'superadmin' };
      next();
    });
  const readNext = nextRecorder();
  await superadminRead(request('/API/SALES', 'GET'), makeResponse().response as never, readNext.next);
  assert.equal(readNext.called(), true, 'case-varied approved inspections remain available to superadmin');

  for (const path of ['/apix/sales', '/apiary/sales', '/not-api/sales']) {
    let reads = 0;
    const middleware = createMaintenanceModeMiddleware(async () => {
      reads += 1;
      return { value: { enabled: true } };
    });
    const next = nextRecorder();
    await middleware(request(path, 'POST'), makeResponse().response as never, next.next);
    assert.equal(reads, 0, `${path} is outside the /api mount boundary`);
    assert.equal(next.called(), true);
  }
});

test('case-normalized routes preserve exact method and path allowlist boundaries', async () => {
  assert.equal(isMaintenanceSuperadminReadAllowed('GET', '/SALES'), true);
  assert.equal(isMaintenanceSuperadminReadAllowed('GET', '/sales/abc'), true);
  assert.equal(isMaintenanceSuperadminReadAllowed('POST', '/EXPORTS/COMPANY-SALES/PREVIEW'), true);
  assert.equal(isMaintenanceSuperadminReadAllowed('POST', '/sales'), false);
  assert.equal(isMaintenanceSuperadminReadAllowed('GET', '/sales/abc/'), false);
  assert.equal(isMaintenanceSuperadminReadAllowed('HEAD', '/sales'), false);
  assert.equal(isMaintenanceSuperadminReadAllowed('GET', '/sales%2fabc'), false);
  assert.equal(isMaintenanceExempt('GET', '/MAINTENANCE/STATUS'), true);
  assert.equal(isMaintenanceExempt('POST', '/MAINTENANCE/STATUS'), false);
  assert.equal(isMaintenanceExempt('GET', '/maintenance/status/'), false);
});

test('case-varied logo upload and deletion are blocked before routed upload or filesystem work', async () => {
  const app = express();
  let uploadOrDeleteReached = 0;
  const middleware = createMaintenanceModeMiddleware(async () => ({ value: { enabled: true } }),
    (req, _res, next) => {
      req.user = { id: 'root', username: 'root', displayName: 'Root', role: 'superadmin' };
      next();
    });
  app.use(middleware);
  app.post('/api/settings/logo', (_req, res) => {
    uploadOrDeleteReached += 1;
    res.sendStatus(201);
  });
  app.delete('/api/settings/logo', (_req, res) => {
    uploadOrDeleteReached += 1;
    res.sendStatus(204);
  });

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    for (const method of ['POST', 'DELETE']) {
      const response = await fetch(`http://127.0.0.1:${address.port}/API/Settings/Logo`, { method });
      assert.equal(response.status, 503, `${method} must be rejected before the route`);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('retry-after'), '300');
      assert.deepEqual(await response.json(), {
        error: 'The system is temporarily unavailable for maintenance.',
        code: 'MAINTENANCE_MODE',
      });
    }
    assert.equal(uploadOrDeleteReached, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('public state excludes enabledBy, updatedAt and other administrator metadata', () => {
  const state = parseMaintenanceState({
    enabled: true, message: 'Please wait', enabledBy: 'private-user-id',
    enabledAt: '2026-11-21T10:00:00.000Z', updatedAt: '2026-11-21T10:01:00.000Z',
  });
  assert.deepEqual(maintenancePublicStatus(state, new Date('2026-11-21T10:02:00.000Z')), {
    enabled: true,
    message: 'Please wait',
    enabledAt: '2026-11-21T10:00:00.000Z',
    estimatedEndAt: null,
    serverTime: '2026-11-21T10:02:00.000Z',
  });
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
  for (const durationMinutes of [5, 15, 30, 60, 120, 1440]) {
    assert.equal(MaintenanceUpdateSchema.safeParse({ enabled: true, message: 'Update', confirmed: true, durationMinutes }).success, true);
  }
  for (const durationMinutes of [4, 1441, -1, 0, 5.5, Number.NaN, Infinity, '15', null, {}, []]) {
    assert.equal(MaintenanceUpdateSchema.safeParse({ enabled: true, message: 'Update', confirmed: true, durationMinutes }).success, false);
  }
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

test('legacy and malformed ETA values safely become unavailable without changing maintenance state', () => {
  assert.equal(parseMaintenanceState({ enabled: true }).estimatedEndAt, null);
  assert.equal(parseMaintenanceState({ enabled: true, estimatedEndAt: null }).estimatedEndAt, null);
  assert.equal(parseMaintenanceState({ enabled: true, estimatedEndAt: 'not-a-date' }).estimatedEndAt, null);
  assert.equal(parseMaintenanceState({ enabled: true, estimatedEndAt: '2026-02-30T10:00:00.000Z' }).estimatedEndAt, null);
  assert.equal(parseMaintenanceState({ enabled: true, estimatedEndAt: '14' }).estimatedEndAt, null);
  assert.equal(parseMaintenanceState({ enabled: true, estimatedEndAt: 123 }).estimatedEndAt, null);
  const disabledWithStaleEta = parseMaintenanceState({ enabled: false, estimatedEndAt: '2026-11-21T10:00:00Z' });
  assert.equal(maintenancePublicStatus(disabledWithStaleEta).estimatedEndAt, null);
});

test('maintenance update uses an ordinary atomic transaction without maintenance lock SQL', async () => {
  const source = await readFile(new URL('../src/modules/maintenance/routes.ts', import.meta.url), 'utf8');
  assert.match(source, /const saved = await prisma\.\$transaction\(async \(tx\)/);
  assert.doesNotMatch(source, /withMaintenanceSettingsTransaction|LOCK TABLE|lock_timeout|pg_advisory_xact_lock/);
  assert.match(source, /estimatedEndAt:/);
});

test('maintenance update audits and returns the state read from the persisted upsert row', async () => {
  const source = await readFile(new URL('../src/modules/maintenance/routes.ts', import.meta.url), 'utf8');
  assert.match(source, /const persisted = await tx\.appSetting\.upsert/);
  assert.match(source, /const savedState = parseMaintenanceState\(persisted\.value\)/);
  assert.match(source, /details: maintenanceAuditChange\(previous, savedState\)/);
  assert.match(source, /return savedState/);
});
