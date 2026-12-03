import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { authorizeRole } from '../src/middleware/authorize-role.js';
import { createSmartSearchRouter } from '../src/modules/search/smart-search-router.js';
import { SmartSearchServiceError, type SmartSearchResponse } from '../src/modules/search/smart-search-service.js';

async function requestAs(role: string | null, query: Record<string, unknown>, search: (input: unknown) => Promise<SmartSearchResponse>) {
  const router = createSmartSearchRouter({
    authenticate(req, _res, next) {
      if (role) (req as Request & { user?: unknown }).user = { id: 'mock-user', username: 'mock', displayName: 'Mock', role };
      next();
    },
    authorizeSuperadmin: authorizeRole('superadmin'),
    service: { search },
  });
  const layers = (router as unknown as { stack: Array<{ handle: Function; route?: { stack: Array<{ handle: Function }> } }> }).stack;
  const routeLayer = layers.find(({ route }) => route)?.route;
  assert.ok(routeLayer);
  const handlers = routeLayer.stack.map(({ handle }) => handle);
  let status = 200;
  let payload: unknown;
  let failure: unknown;
  const response = {
    status(code: number) { status = code; return this; },
    json(value: unknown) { payload = value; return this; },
  } as unknown as Response;
  const req = { query } as unknown as Request;
  await new Promise<void>((resolve) => layers[0].handle(req, response, resolve));
  await handlers[0](req, response, (error?: unknown) => { if (error) failure = error; });
  if (status === 200) await handlers[1](req, response, (error?: unknown) => { if (error) failure = error; });
  await new Promise((resolve) => setImmediate(resolve));
  if (failure) throw failure;
  return { status, payload };
}

const validResponse: SmartSearchResponse = {
  category: 'sales', records: [{ type: 'sale', id: 'synthetic-sale' }],
  pagination: { page: 1, limit: 25, hasMore: false }, scope: { kind: 'all' },
};

test('unauthenticated requests are denied before validation or repository execution', async () => {
  let called = false;
  const response = await requestAs(null, {}, async () => { called = true; return validResponse; });
  assert.equal(response.status, 401);
  assert.equal(called, false);
});

test('admin, cashier, viewer, and other non-superadmin roles are denied before search', async () => {
  for (const role of ['admin', 'user', 'viewer', 'cashier']) {
    let called = false;
    const response = await requestAs(role, { q: 'amount:1' }, async () => { called = true; return validResponse; });
    assert.equal(response.status, 403, role);
    assert.equal(called, false, role);
    assert.equal(JSON.stringify(response.payload).includes('synthetic'), false);
  }
});

test('authenticated Superadmin may search and spoofed role query parameters do not grant access', async () => {
  let input: unknown;
  const accepted = await requestAs('superadmin', { q: 'amount:1', page: '2', limit: '50' }, async (request) => {
    input = request;
    return validResponse;
  });
  assert.equal(accepted.status, 200);
  assert.deepEqual(input, { query: 'amount:1', page: 2, limit: 50, role: 'superadmin' });

  let called = false;
  const denied = await requestAs('admin', { q: 'amount:1', role: 'superadmin' }, async () => { called = true; return validResponse; });
  assert.equal(denied.status, 403);
  assert.equal(called, false);
});

test('query validation rejects invalid page, excessive limit, and unknown parameters', async () => {
  for (const query of [
    { q: 'amount:1', page: '0' },
    { q: 'amount:1', page: '1001' },
    { q: 'amount:1', limit: '101' },
    { q: 'amount:1', role: 'superadmin' },
    { q: 'x'.repeat(513) },
  ]) {
    let called = false;
    const response = await requestAs('superadmin', query, async () => { called = true; return validResponse; });
    assert.equal(response.status, 400);
    assert.equal(called, false);
    assert.equal(JSON.stringify(response.payload).includes('stack'), false);
  }
});

test('service validation and company resolution errors use stable structured responses', async () => {
  const invalid = await requestAs('superadmin', { q: 'amount:1' }, async () => {
    throw new SmartSearchServiceError('Invalid Smart Search command.', 400, 'INVALID_SMART_SEARCH', [{ code: 'INVALID_AMOUNT' }]);
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.payload, { error: 'Invalid Smart Search command.', code: 'INVALID_SMART_SEARCH', details: [{ code: 'INVALID_AMOUNT' }] });
  const ambiguous = await requestAs('superadmin', { q: 'company:alpha missing:sale' }, async () => {
    throw new SmartSearchServiceError('A company filter matches more than one company.', 422, 'AMBIGUOUS_COMPANY');
  });
  assert.equal(ambiguous.status, 422);
  assert.deepEqual(ambiguous.payload, { error: 'A company filter matches more than one company.', code: 'AMBIGUOUS_COMPANY' });
});

test('bounded group-member pagination is accepted and forwarded from the strict query schema', async () => {
  let input: unknown;
  const response = await requestAs('superadmin', { q: 'duplicate:barcode', page: '1', limit: '25', groupId: '00125', memberPage: '2', memberLimit: '10' }, async (request) => {
    input = request;
    return { ...validResponse, category: 'duplicateBarcode', records: [] };
  });
  assert.equal(response.status, 200);
  assert.deepEqual(input, { query: 'duplicate:barcode', page: 1, limit: 25, groupId: '00125', memberPage: 2, memberLimit: 10, role: 'superadmin' });
});
