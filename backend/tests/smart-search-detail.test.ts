import assert from 'node:assert/strict';
import test from 'node:test';
import { createSmartSearchDetailService, SmartSearchDetailError } from '../src/modules/search/smart-search-detail-service.ts';
import { createPrismaSmartSearchDetailRepository } from '../src/modules/search/smart-search-detail-prisma-repository.ts';
import { createSmartSearchRouter } from '../src/modules/search/smart-search-router.ts';
import { authorizeRole } from '../src/middleware/authorize-role.ts';
import type { Request, Response } from 'express';

const company = { id: 'company-id', code: 'ALPHA1', name: 'Alpha 1' };
const student = { id: 'student-id', studentNumber: '00125', barcode: '00125', fullName: 'Synthetic Student', isActive: true, company };
const sale = {
  id: 'sale-id', saleNumber: 'SL-00125', company, student, status: 'void', subtotal: '100.1', packingCharge: '20', grandTotal: '120.10',
  createdBy: { username: 'cashier', displayName: 'Synthetic Cashier' }, createdAt: new Date('2026-12-03T04:00:00.000Z'),
  completedAt: null, voidedAt: new Date('2026-12-03T05:00:00.000Z'), voidedBy: { username: 'manager', displayName: 'Synthetic Manager' }, voidReason: 'synthetic reason',
};

function mockedRepository(overrides: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const repository = {
    async findSale(id: string) { calls.push(['findSale', id]); return sale; },
    async findSaleItems(id: string, page: unknown) { calls.push(['findSaleItems', id, page]); return { rows: [{ id: 'item-id', skuSnapshot: 'SKU-1', quantity: 2, unitPrice: '50.05', lineTotal: '100.10', item: { nameEn: 'Current catalog item' }, unitCost: 'secret' }], hasMore: false }; },
    async findSaleActivity(id: string, page: unknown) { calls.push(['findSaleActivity', id, page]); return { rows: [
      { id: 'event-1', action: 'sale.created', createdAt: new Date('2026-12-03T04:00:00.000Z'), user: { username: 'cashier', displayName: 'Synthetic Cashier' }, details: { secret: true } },
      { id: 'event-2', action: 'unrecognized', createdAt: new Date(), user: null, details: { secret: true } },
    ], hasMore: false }; },
    async findStudent(id: string) { calls.push(['findStudent', id]); return { id, student, company, isActive: true, createdAt: new Date('2026-12-01T04:00:00.000Z') }; },
    async findStudentSales(id: string, companyId: string, page: unknown) { calls.push(['findStudentSales', id, companyId, page]); return { rows: [], hasMore: false }; },
    ...overrides,
  };
  return { repository, calls };
}

test('non-Superadmin detail service calls are denied before repository access', async () => {
  const { repository, calls } = mockedRepository();
  const service = createSmartSearchDetailService(repository);
  for (const role of ['admin', 'cashier', 'viewer', 'user', '']) {
    await assert.rejects(service.sale({ role, saleId: 'sale-id', itemPage: 1, itemLimit: 25, activityPage: 1, activityLimit: 25 }), (error: unknown) => error instanceof SmartSearchDetailError && error.status === 403);
    await assert.rejects(service.student({ role, studentId: 'student-id', page: 1, limit: 25 }), (error: unknown) => error instanceof SmartSearchDetailError && error.status === 403);
  }
  assert.deepEqual(calls, []);
});

test('sale details select authoritative id and serialize stored amounts without exposing raw audit payloads', async () => {
  const { repository, calls } = mockedRepository();
  const result = await createSmartSearchDetailService(repository).sale({ role: 'superadmin', saleId: 'sale-id', itemPage: 1, itemLimit: 25, activityPage: 1, activityLimit: 25 });
  assert.deepEqual(calls.slice(0, 3).map((call) => call[0]), ['findSale', 'findSaleItems', 'findSaleActivity']);
  assert.deepEqual(result.amounts, { subtotal: '100.10', packingCharge: '20.00', grandTotal: '120.10' });
  assert.equal(result.status, 'void');
  assert.equal(result.items.records[0].unitPrice, '50.05');
  assert.equal(result.items.records[0].lineTotal, '100.10');
  assert.equal(result.items.records[0].unitCost, undefined);
  assert.equal(result.items.records[0].currentItemName, 'Current catalog item');
  assert.deepEqual(result.activity.records.map(({ description }) => description), ['Sale created']);
  assert.equal(JSON.stringify(result).includes('secret'), false);
  assert.equal(result.voidReason, 'synthetic reason');
});

test('student details include students without sales and constrain sales by authoritative company id', async () => {
  const { repository, calls } = mockedRepository();
  const result = await createSmartSearchDetailService(repository).student({ role: 'superadmin', studentId: 'student-id', page: 1, limit: 25 });
  assert.equal(result.student.barcode, '00125');
  assert.deepEqual(result.sales.records, []);
  assert.equal(calls[1][0], 'findStudentSales');
  assert.equal(calls[1][1], 'student-id');
  assert.equal(calls[1][2], 'company-id');
});

test('missing records and excessive pagination return stable errors before dependent reads', async () => {
  const { repository, calls } = mockedRepository({ async findSale() { calls.push(['findSale']); return null; } });
  const service = createSmartSearchDetailService(repository);
  await assert.rejects(service.sale({ role: 'superadmin', saleId: 'not-found', itemPage: 1, itemLimit: 25, activityPage: 1, activityLimit: 25 }), (error: unknown) => error instanceof SmartSearchDetailError && error.status === 404);
  assert.equal(calls.length, 1);
  await assert.rejects(service.student({ role: 'superadmin', studentId: 'student-id', page: 1, limit: 101 }), (error: unknown) => error instanceof SmartSearchDetailError && error.code === 'INVALID_PAGINATION');
});

test('Prisma detail repository uses bounded explicit read projections without raw audit payloads', async () => {
  const calls: Array<{ model: string; args: any }> = [];
  const models = {
    sale: { findUnique: async (args: any) => { calls.push({ model: 'sale', args }); return null; }, findMany: async (args: any) => { calls.push({ model: 'saleMany', args }); return []; } },
    student: { findUnique: async (args: any) => { calls.push({ model: 'student', args }); return null; } },
    saleItem: { findMany: async (args: any) => { calls.push({ model: 'saleItem', args }); return []; } },
    auditLog: { findMany: async (args: any) => { calls.push({ model: 'auditLog', args }); return []; } },
  };
  const prisma = {
    ...models,
    $transaction: async (run: (tx: any) => Promise<unknown>, options: unknown) => {
      calls.push({ model: 'transaction', args: options });
      const tx: any = { ...models };
      tx.$executeRaw = async (sql: any) => { calls.push({ model: 'readOnlySetting', args: sql.sql }); return 0; };
      return run(tx);
    },
  } as any;
  const repository = createPrismaSmartSearchDetailRepository(prisma);
  await repository.findSale('authoritative-sale-id');
  await repository.findSaleItems('authoritative-sale-id', { page: 2, limit: 25 });
  await repository.findSaleActivity('authoritative-sale-id', { page: 1, limit: 25 });
  await repository.findStudentSales('authoritative-student-id', 'stored-company-id', { page: 1, limit: 25 });
  const saleSelect = calls.find(({ model }) => model === 'sale')!.args.select;
  assert.equal(saleSelect.student.select.phone, undefined);
  assert.equal(saleSelect.company.select.notes, undefined);
  assert.equal(saleSelect.creator.select.passwordHash, undefined);
  const itemCall = calls.find(({ model }) => model === 'saleItem')!.args;
  assert.equal(itemCall.skip, 25); assert.equal(itemCall.take, 26);
  assert.equal(itemCall.select.unitCost, undefined);
  const historyCall = calls.find(({ model }) => model === 'auditLog')!.args;
  assert.equal(historyCall.select.details, undefined);
  assert.equal(historyCall.take, 26);
  const studentSalesCall = calls.find(({ model }) => model === 'saleMany')!.args;
  assert.deepEqual(studentSalesCall.where, { studentId: 'authoritative-student-id', companyId: 'stored-company-id' });
  assert.equal(studentSalesCall.take, 26);
  assert.deepEqual(calls.filter(({ model }) => model === 'readOnlySetting').map(({ args }) => args), [
    'SET TRANSACTION READ ONLY', "SET LOCAL statement_timeout = '5000ms'",
    'SET TRANSACTION READ ONLY', "SET LOCAL statement_timeout = '5000ms'",
    'SET TRANSACTION READ ONLY', "SET LOCAL statement_timeout = '5000ms'",
    'SET TRANSACTION READ ONLY', "SET LOCAL statement_timeout = '5000ms'",
  ]);
});

async function detailRouteRequest(role: string | null, path: string, query: Record<string, unknown> = {}, recordId = '00000000-0000-4000-8000-000000000001') {
  let calls = 0;
  const router = createSmartSearchRouter({
    authenticate(req, _res, next) { if (role) (req as Request & { user?: unknown }).user = { id: 'synthetic', username: 'test', displayName: 'Test', role }; next(); },
    authorizeSuperadmin: authorizeRole('superadmin'),
    service: { async search() { throw new Error('ordinary Smart Search should not be called'); } },
    detailService: {
      async sale() { calls++; return { type: 'sale', id: 'synthetic' }; },
      async student() { calls++; return { type: 'student', id: 'synthetic' }; },
    },
  });
  const routeLayer = (router as any).stack.find((layer: any) => layer.route?.path === path);
  assert.ok(routeLayer);
  let status = 200; let payload: unknown; let cache = '';
  const response = {
    status(code: number) { status = code; return this; },
    json(value: unknown) { payload = value; return this; },
    setHeader(_key: string, value: string) { cache = value; },
  } as unknown as Response;
  const req = { params: path.includes('sales') ? { saleId: recordId } : { studentId: recordId }, query } as unknown as Request;
  const stack = (router as any).stack as any[];
  for (const layer of stack.filter((candidate) => !candidate.route)) await new Promise<void>((resolve) => layer.handle(req, response, resolve));
  const [authorize, handler] = routeLayer.route.stack.map((layer: any) => layer.handle);
  await new Promise<void>((resolve) => { authorize(req, response, resolve); setImmediate(resolve); });
  if (status === 200) await handler(req, response, () => undefined);
  return { status, payload, cache, calls };
}

test('detail routes deny all non-Superadmin roles before calling the record service', async () => {
  for (const role of [null, 'admin', 'cashier', 'viewer', 'user']) {
    const result = await detailRouteRequest(role, '/sales/:saleId');
    assert.equal(result.status, role ? 403 : 401, String(role));
    assert.equal(result.calls, 0);
    assert.equal(result.cache, 'private, no-store');
  }
  const accepted = await detailRouteRequest('superadmin', '/sales/:saleId');
  assert.equal(accepted.status, 200);
  assert.equal(accepted.calls, 1);
});

test('detail route rejects malformed ids and client-supplied company scope', async () => {
  const invalidId = await detailRouteRequest('superadmin', '/sales/:saleId', {}, 'not-a-uuid');
  assert.equal(invalidId.status, 400);
  assert.equal(invalidId.calls, 0);
  const badQuery = await detailRouteRequest('superadmin', '/students/:studentId', { companyId: 'spoofed' });
  assert.equal(badQuery.status, 400);
  assert.equal(badQuery.calls, 0);
  const invalid = await detailRouteRequest('superadmin', '/students/:studentId', { page: '0' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.calls, 0);
});
