import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import express from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Prisma } from '@prisma/client';
import { getSaleEditRevision } from '../src/modules/sales/sale-edit-rules.ts';
import { getOtherInvoiceRevision } from '../src/modules/other-invoices/edit-rules.ts';
import { errorHandler } from '../src/middleware/error-handler.ts';

const backend = resolve(import.meta.dirname, '..');
let requestFinance = false;
let requestItemEdit = false;
let requestReports = false;
let companyAccess = true;
let maintenanceEnabled = false;
let persistentMutationCalls = 0;
const maintenanceGateStatements: string[] = [];
const persistentMethods = new Set([
  'sale.create', 'sale.update', 'sale.updateMany', 'sale.delete', 'sale.deleteMany',
  'student.create', 'student.update', 'student.updateMany', 'student.delete', 'student.deleteMany',
  'inventory.create', 'inventory.update', 'inventory.updateMany', 'inventory.upsert', 'inventory.delete',
  'stockMovement.create', 'stockAlert.create', 'stockAlert.update', 'stockAlert.updateMany',
  'saleItem.create', 'saleItem.createMany', 'saleItem.update', 'saleItem.updateMany', 'saleItem.deleteMany',
  'otherInvoice.create', 'otherInvoice.update', 'otherInvoice.updateMany', 'otherInvoice.delete',
  'otherInvoiceItem.create', 'otherInvoiceItem.createMany', 'otherInvoiceItem.update', 'otherInvoiceItem.deleteMany',
  'auditLog.create',
]);

const defaults = async () => [];
const db: Record<string, any> = {};
for (const model of ['item', 'inventory', 'sale', 'saleItem', 'stockAlert', 'auditLog', 'userCompany', 'company', 'otherInvoice', 'otherInvoiceItem', 'student', 'stockMovement', 'salaryEntry', 'expense', 'appSetting']) {
  db[model] = new Proxy({}, { get: (_target, key: string) => db[`${model}.${String(key)}`] ?? defaults });
}
db.$queryRaw = async () => [];
db.$transaction = async (callback: (tx: unknown) => Promise<unknown>) => callback(db);
db.$executeRaw = async (strings: TemplateStringsArray) => {
  const sql = strings.join('').replace(/\s+/g, ' ').trim();
  if (sql.startsWith('LOCK TABLE public.app_settings')) maintenanceGateStatements.push(sql);
  return 1;
};

const auth = async (req: any, res: any, next: any) => {
  const role = req.get('x-test-role');
  if (!role) return res.status(401).json({ error: 'Not authenticated' });
  requestFinance = req.get('x-test-finance') === 'allow';
  requestItemEdit = req.get('x-test-item-edit') === 'allow';
  requestReports = req.get('x-test-reports') === 'allow';
  companyAccess = req.get('x-test-company') !== 'deny';
  req.user = { id: 'test-user', role, username: 'tester', displayName: 'Test User' };
  return next();
};
const authModule = pathToFileURL(resolve(backend, 'src/middleware/authenticate.ts')).href;
const authorizeModule = pathToFileURL(resolve(backend, 'src/middleware/authorize.ts')).href;
const companyAuthModule = pathToFileURL(resolve(backend, 'src/middleware/authorize-company.ts')).href;
const roleAuthModule = pathToFileURL(resolve(backend, 'src/middleware/authorize-role.ts')).href;
const dbModule = pathToFileURL(resolve(backend, 'src/config/database.ts')).href;

mock.module(dbModule, { exports: { prisma: db } });
mock.module(authModule, { exports: { authenticate: auth, AuthRequest: class {} } });
mock.module(authorizeModule, { exports: {
  authorize: (permission: string) => (req: any, res: any, next: any) => {
    if (permission === 'finance:view' && !((req.user?.role === 'admin' || req.user?.role === 'superadmin') && requestFinance)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (permission === 'reports:view' && !(['admin', 'superadmin'].includes(req.user?.role) || requestReports)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    return next();
  },
  authorizeAnyCompany: () => (_req: any, _res: any, next: any) => next(),
  checkGlobalPermission: async (_id: string, _role: string, permission: string) => ({
    allowed: permission === 'items:edit' ? requestItemEdit : requestFinance,
  }),
  hasRolePermission: () => true,
} });
mock.module(companyAuthModule, { exports: { authorizeCompany: () => (req: any, res: any, next: any) => {
  if (req.get('x-test-company') === 'deny') return res.status(403).json({ error: 'Forbidden' });
  return next();
} } });
mock.module(roleAuthModule, { exports: { authorizeRole: (...roles: string[]) => (req: any, res: any, next: any) => roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'Forbidden' }) } });
mock.module(pathToFileURL(resolve(backend, 'src/lib/company-permissions.ts')).href, { exports: {
  hasCompanyPermission: async () => companyAccess,
} });
mock.module(pathToFileURL(resolve(backend, 'src/modules/reports/sales-by-company-data.ts')).href, { exports: {
  getSalesByCompanyData: async () => ({
    rows: [{ companyId: '11111111-1111-4111-8111-111111111111', companyName: 'Alpha', companyCode: 'A', salesCount: 2, itemsRevenue: 10, packingRevenue: 1, totalRevenue: 11, avgSaleValue: 5.5 }],
    totals: { salesCount: 2, itemsRevenue: 10, packingRevenue: 1, totalRevenue: 11 },
  }),
} });
mock.module(pathToFileURL(resolve(backend, 'src/modules/reports/sales-by-company-pdf.ts')).href, { exports: {
  buildSalesByCompanyPdf: async () => ({ filename: 'report.pdf', buffer: Buffer.from('fixture pdf') }),
} });
mock.module(pathToFileURL(resolve(backend, 'src/modules/reports/sales-pdf.ts')).href, { exports: {
  buildSalesPdf: async () => ({ filename: 'company.pdf', buffer: Buffer.from('fixture company pdf') }),
} });
mock.module(pathToFileURL(resolve(backend, 'src/modules/reports/exports.ts')).href, { exports: {
  buildSalesByCompanyWorkbook: async () => ({ filename: 'report.xlsx', buffer: Buffer.from('fixture xlsx') }),
  buildItemsPerformanceWorkbook: async () => ({ filename: 'items.xlsx', buffer: Buffer.from('fixture items xlsx') }),
} });
mock.module(pathToFileURL(resolve(backend, 'src/modules/sales/sale-edit-persistence.ts')).href, { exports: {
  persistSaleEdit: async () => saleFixture,
} });
mock.module(pathToFileURL(resolve(backend, 'src/modules/sales/sale-transactions.ts')).href, { exports: {
  lockSaleForUpdate: async () => saleFixture,
  voidSaleInTransaction: async () => saleFixture,
} });

const [items, sales, otherInvoices, stock, alerts, audit, reports] = await Promise.all([
  import('../src/modules/items/routes.ts'),
  import('../src/modules/sales/routes.ts'),
  import('../src/modules/other-invoices/routes.ts'),
  import('../src/modules/stock/routes.ts'),
  import('../src/modules/alerts/routes.ts'),
  import('../src/modules/audit/routes.ts'),
  import('../src/modules/reports/routes.ts'),
]);

const app = express();
app.use(express.json());
app.use('/api/items', items.default);
app.use('/api/sales', sales.default);
app.use('/api/other-invoices', otherInvoices.default);
app.use('/api/stock', stock.default);
app.use('/api/alerts', alerts.default);
app.use('/api/audit', audit.default);
app.use('/api/reports', reports.default);
app.use(errorHandler);
const server = createServer(app);
await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Test HTTP server did not bind');
const baseUrl = `http://127.0.0.1:${address.port}/api`;

function setMethod(modelMethod: string, implementation: (...args: any[]) => any) {
  db[modelMethod] = async (...args: any[]) => {
    if (persistentMethods.has(modelMethod)) persistentMutationCalls += 1;
    return implementation(...args);
  };
}
setMethod('appSetting.findUnique', async ({ where }: any) => where.key === 'global_maintenance'
  ? { value: { enabled: maintenanceEnabled } }
  : null);
function project(value: any, select: Record<string, any>): any {
  return Object.fromEntries(Object.entries(select).flatMap(([key, selection]) => {
    if (selection === true) return [[key, value[key]]];
    if (selection && typeof selection === 'object' && value[key] != null) {
      const nested = selection.select ?? selection;
      return [[key, Array.isArray(value[key]) ? value[key].map((entry: any) => project(entry, nested)) : project(value[key], nested)]];
    }
    return [];
  }));
}
async function get(path: string, headers: Record<string, string> = { 'x-test-role': 'user' }) {
  return fetch(`${baseUrl}${path}`, { headers });
}
const itemFixture = {
  id: '44444444-4444-4444-8444-444444444444', sku: '01', nameEn: 'Pen', nameSi: 'පෑන', description: null,
  costPrice: '4.00', marketPrice: '8.00', sellingPrice: '6.00', colorCode: null,
  isActive: true, studentBillingEnabled: true, createdAt: new Date(), updatedAt: new Date(),
  inventory: { quantity: 12, lowStockThreshold: 5, updatedAt: new Date() },
};
const decimalJson = (value: string) => new Prisma.Decimal(value).toJSON();
const saleCreatedAt = new Date('2026-11-26T10:15:30.000Z');
const saleCompletedAt = new Date('2026-11-26T10:20:00.000Z');
const saleFixture = {
  id: '22222222-2222-4222-8222-222222222222', saleNumber: 'INV-A-1', companyId: '11111111-1111-4111-8111-111111111111', status: 'completed',
  createdAt: saleCreatedAt, completedAt: saleCompletedAt,
  subtotal: new Prisma.Decimal('12.00'), packingCharge: new Prisma.Decimal('1.25'), grandTotal: new Prisma.Decimal('13.25'),
  student: { id: 'student-id', companyId: '11111111-1111-4111-8111-111111111111', studentNumber: '001', barcode: '0001', fullName: 'Student', company: { id: '11111111-1111-4111-8111-111111111111', name: 'Alpha', code: 'A', isActive: true, packingChargeEnabled: true, packingCharge: new Prisma.Decimal('1.25') } },
  company: { id: '11111111-1111-4111-8111-111111111111', code: 'A', packingChargeEnabled: true, packingCharge: new Prisma.Decimal('1.25') },
  items: [{ id: 'line-id', quantity: 2, unitCost: new Prisma.Decimal('2.00'), unitMarketPrice: new Prisma.Decimal('8.00'), unitPrice: new Prisma.Decimal('6.00'), lineTotal: new Prisma.Decimal('12.00'), item: itemFixture }],
  creator: { id: 'user-id', displayName: 'Test User' },
};

test('actual item list route filters pricing for user/viewer and retains it for effective item administrators', async () => {
  setMethod('item.findMany', async (args: any) => [project(itemFixture, args.select)]);
  setMethod('item.count', async () => 1);
  assert.equal((await get('/items', {})).status, 401);
  for (const role of ['user', 'viewer']) {
    const response = await get('/items', { 'x-test-role': role });
    const body = await response.json() as any[];
    assert.equal(response.status, 200);
    assert.equal('costPrice' in body[0], false);
    assert.equal('marketPrice' in body[0], false);
    assert.equal(body[0].sellingPrice, '6.00');
    assert.equal(body[0].inventory.quantity, 12);
  }
  const admin = await get('/items', { 'x-test-role': 'admin', 'x-test-item-edit': 'allow' });
  const adminBody = await admin.json() as any[];
  assert.equal(adminBody[0].costPrice, '4.00');
  assert.equal(adminBody[0].marketPrice, '8.00');
  const superadmin = await get('/items', { 'x-test-role': 'superadmin', 'x-test-item-edit': 'allow' });
  assert.equal((await superadmin.json() as any[])[0].costPrice, '4.00');
});

test('actual sales list and detail routes omit internal costs and current item prices, retaining bill and market snapshots', async () => {
  db.$queryRaw = async () => [{ id: saleFixture.id }];
  setMethod('sale.count', async () => 1);
  setMethod('sale.groupBy', async () => [{ status: 'completed', _count: { _all: 1 } }]);
  setMethod('sale.findMany', async () => [saleFixture]);
  setMethod('sale.aggregate', async () => ({ _sum: { grandTotal: '12.00' } }));
  const list = await get('/sales?companyId=11111111-1111-4111-8111-111111111111', { 'x-test-role': 'user' });
  const listBody = await list.json() as any;
  assert.equal(list.status, 200, JSON.stringify(listBody));
  const listedLine = listBody.items[0].items[0];
  assert.equal(listBody.items[0].grandTotal, decimalJson('13.25'));
  assert.equal(listBody.items[0].canEdit, true);
  assert.equal(listBody.items[0].subtotal, decimalJson('12.00'));
  assert.equal(listBody.items[0].packingCharge, decimalJson('1.25'));
  assert.equal(listBody.items[0].createdAt, saleCreatedAt.toISOString());
  assert.equal(listBody.items[0].completedAt, saleCompletedAt.toISOString());
  assert.equal(listedLine.unitPrice, decimalJson('6.00'));
  assert.equal(listedLine.lineTotal, decimalJson('12.00'));
  assert.equal(listedLine.quantity, 2);
  assert.equal(listedLine.unitMarketPrice, decimalJson('8.00'));
  assert.equal(Number(listBody.items[0].grandTotal), 13.25);
  assert.equal(Number(listedLine.unitPrice), 6);
  assert.equal(new Date(listBody.items[0].createdAt).toISOString(), saleCreatedAt.toISOString());
  assert.equal('unitCost' in listedLine, false);
  assert.equal('costPrice' in listedLine.item, false);
  assert.equal('marketPrice' in listedLine.item, false);
  assert.equal('completedValue' in listBody, false);
  const grantedUserList = await get('/sales?companyId=11111111-1111-4111-8111-111111111111', { 'x-test-role': 'user', 'x-test-finance': 'allow' });
  assert.equal('completedValue' in await grantedUserList.json() as any, false);
  const financeAdminList = await get('/sales?companyId=11111111-1111-4111-8111-111111111111', { 'x-test-role': 'admin', 'x-test-finance': 'allow' });
  assert.equal((await financeAdminList.json() as any).completedValue, '12.00');
  for (const [role, finance, expectedAggregate] of [
    ['superadmin', 'allow', true], ['superadmin', 'deny', false],
    ['admin', 'deny', false], ['viewer', 'deny', false], ['viewer', 'allow', true],
    ['user', 'allow', false],
  ] as const) {
    const response = await get('/sales?companyId=11111111-1111-4111-8111-111111111111', {
      'x-test-role': role, 'x-test-finance': finance,
    });
    const body = await response.json() as any;
    assert.equal(response.status, 200);
    assert.equal(body.items[0].grandTotal, decimalJson('13.25'), `${role} individual amount`);
    assert.equal('completedValue' in body, expectedAggregate, `${role} finance=${finance}`);
  }
  const listCompanyDenied = await get('/sales?companyId=11111111-1111-4111-8111-111111111111', {
    'x-test-role': 'user', 'x-test-company': 'deny',
  });
  assert.equal(listCompanyDenied.status, 403);

  setMethod('sale.findUnique', async () => saleFixture);
  const detail = await get('/sales/22222222-2222-4222-8222-222222222222', { 'x-test-role': 'user' });
  const detailBody = await detail.json() as any;
  assert.equal(detailBody.grandTotal, decimalJson('13.25'));
  assert.equal(detailBody.canEdit, true);
  assert.equal(detailBody.subtotal, decimalJson('12.00'));
  assert.equal(detailBody.packingCharge, decimalJson('1.25'));
  assert.equal(detailBody.createdAt, saleCreatedAt.toISOString());
  assert.equal(detailBody.completedAt, saleCompletedAt.toISOString());
  assert.equal(detailBody.items[0].unitPrice, decimalJson('6.00'));
  assert.equal(detailBody.items[0].lineTotal, decimalJson('12.00'));
  assert.equal(detailBody.items[0].quantity, 2);
  assert.equal(Number(detailBody.grandTotal), 13.25);
  assert.equal(Number(detailBody.items[0].lineTotal), 12);
  assert.equal(new Date(detailBody.createdAt).toISOString(), saleCreatedAt.toISOString());
  assert.equal(String(Number(detailBody.packingCharge ?? 0)), '1.25');
  assert.equal(String(Number(detailBody.items[0].unitPrice || 0)), '6');
  assert.equal(Number.isFinite(Number(detailBody.items[0].unitPrice)), true);
  assert.equal('unitCost' in detailBody.items[0], false);
  assert.equal('marketPrice' in detailBody.items[0].item, false);
  for (const role of ['superadmin', 'admin', 'user', 'viewer']) {
    const roleResponse = await get('/sales/22222222-2222-4222-8222-222222222222', { 'x-test-role': role });
    const roleBody = await roleResponse.json() as any;
    assert.equal(roleResponse.status, 200);
    assert.equal(roleBody.grandTotal, decimalJson('13.25'), `${role} individual bill amount`);
    assert.equal(roleBody.items[0].unitPrice, decimalJson('6.00'), `${role} individual unit price`);
  }
  const denied = await get('/sales/22222222-2222-4222-8222-222222222222', { 'x-test-role': 'user', 'x-test-company': 'deny' });
  assert.equal(denied.status, 403);

  setMethod('sale.findUnique', async () => saleFixture);
  setMethod('item.findMany', async (args: any) => [project(itemFixture, args.select)]);
  const editItems = await get('/sales/22222222-2222-4222-8222-222222222222/edit-items', { 'x-test-role': 'user' });
  const editItemsBody = await editItems.json() as any[];
  assert.equal(editItemsBody[0].sellingPrice, '6.00');
  assert.equal('costPrice' in editItemsBody[0], false);
  assert.equal('marketPrice' in editItemsBody[0], false);
});

test('actual sale creation response preserves invoice values and timestamps but strips internal cost snapshots', async () => {
  setMethod('student.findFirst', async () => ({ id: 'student-id', companyId: saleFixture.companyId, company: { id: '11111111-1111-4111-8111-111111111111', code: 'A', isActive: true, packingChargeEnabled: true, packingCharge: new Prisma.Decimal('1.25') } }));
  setMethod('item.findMany', async () => [{ ...itemFixture, inventory: itemFixture.inventory }]);
  setMethod('sale.findFirst', async () => null);
  setMethod('sale.create', async () => saleFixture);
  setMethod('inventory.updateMany', async () => ({ count: 1 }));
  setMethod('inventory.findUniqueOrThrow', async () => ({ itemId: 'item-id', quantity: 10, lowStockThreshold: 5 }));
  setMethod('stockMovement.create', async () => ({}));
  setMethod('stockAlert.updateMany', async () => ({ count: 0 }));
  setMethod('stockAlert.findFirst', async () => null);
  setMethod('stockAlert.create', async () => ({}));
  setMethod('auditLog.create', async () => ({}));
  const response = await fetch(`${baseUrl}/sales`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'user' },
    body: JSON.stringify({
      companyId: saleFixture.companyId, studentId: '33333333-3333-4333-8333-333333333333',
      items: [{ itemId: itemFixture.id, quantity: 2 }], packingCharge: 1.25,
    }),
  });
  const body = await response.json() as any;
  assert.equal(response.status, 201, JSON.stringify(body));
  assert.equal(body.grandTotal, decimalJson('13.25'));
  assert.equal(body.subtotal, decimalJson('12.00'));
  assert.equal(body.packingCharge, decimalJson('1.25'));
  assert.equal(body.createdAt, saleCreatedAt.toISOString());
  assert.equal(body.completedAt, saleCompletedAt.toISOString());
  assert.equal(body.items[0].unitPrice, decimalJson('6.00'));
  assert.equal(body.items[0].lineTotal, decimalJson('12.00'));
  assert.equal(Number(body.grandTotal), 13.25);
  assert.equal(new Date(body.createdAt).toISOString(), saleCreatedAt.toISOString());
  assert.equal('unitCost' in body.items[0], false);
  assert.equal('costPrice' in body.items[0].item, false);
  assert.equal(body.items[0].unitMarketPrice, decimalJson('8.00'));
});

test('maintenance gate rejects every integrated sales, stock, Other Invoice, and alert mutation before persistent writes', async () => {
  maintenanceEnabled = true;
  persistentMutationCalls = 0;
  maintenanceGateStatements.length = 0;
  companyAccess = true;
  setMethod('item.findUnique', async () => itemFixture);
  setMethod('sale.findUnique', async () => saleFixture);

  const id = '22222222-2222-4222-8222-222222222222';
  const itemId = itemFixture.id;
  const commonSale = {
    companyId: saleFixture.companyId,
    items: [{ itemId, quantity: 2 }],
    packingCharge: 1.25,
  };
  const requests: Array<{ path: string; method: string; body?: unknown }> = [
    { path: '/sales', method: 'POST', body: { ...commonSale, studentId: '33333333-3333-4333-8333-333333333333' } },
    { path: '/sales/with-student', method: 'POST', body: { ...commonSale, student: { mode: 'new', studentNumber: '0099', barcode: '0088', fullName: 'Synthetic Student' } } },
    { path: `/sales/${id}`, method: 'PATCH', body: { expectedRevision: getSaleEditRevision(saleFixture as any), packingCharge: 1.25, items: [{ itemId, quantity: 2, unitPrice: 6 }] } },
    { path: `/sales/${id}/void`, method: 'POST', body: { reason: 'Synthetic maintenance test' } },
    { path: '/stock/movements', method: 'POST', body: { itemId, reason: 'purchase', quantityDelta: 2 } },
    { path: `/stock/${itemId}/threshold`, method: 'PATCH', body: { lowStockThreshold: 7 } },
    { path: `/alerts/${id}/read`, method: 'POST', body: {} },
    { path: '/alerts/read-all', method: 'POST', body: {} },
    { path: '/other-invoices', method: 'POST', body: { invoiceDate: '2026-11-26', items: [{ itemId, quantity: 1 }] } },
    { path: `/other-invoices/${id}`, method: 'PATCH', body: { invoiceDate: '2026-11-26', items: [{ itemId, quantity: 1 }], expectedRevision: 'a'.repeat(64) } },
    { path: `/other-invoices/${id}/void`, method: 'POST', body: { reason: 'Synthetic maintenance test' } },
  ];

  try {
    for (const request of requests) {
      const response = await fetch(`${baseUrl}${request.path}`, {
        method: request.method,
        headers: { 'content-type': 'application/json', 'x-test-role': 'superadmin' },
        body: JSON.stringify(request.body ?? {}),
      });
      const body = await response.json() as any;
      assert.equal(response.status, 503, `${request.method} ${request.path}: ${JSON.stringify(body)}`);
      assert.equal(body.code, 'MAINTENANCE_MODE', `${request.method} ${request.path}`);
    }
    assert.equal(maintenanceGateStatements.length, requests.length);
    assert.ok(maintenanceGateStatements.every((sql) => sql === 'LOCK TABLE public.app_settings IN ROW SHARE MODE'));
    assert.equal(persistentMutationCalls, 0);
  } finally {
    maintenanceEnabled = false;
  }
});

test('disabled maintenance allows stock and alert acknowledgement callbacks with existing response shapes', async () => {
  maintenanceEnabled = false;
  setMethod('item.findUnique', async () => itemFixture);
  setMethod('inventory.upsert', async ({ update, create }: any) => ({
    itemId: itemFixture.id,
    quantity: update?.quantity?.increment ? 14 : (create?.quantity ?? 12),
    lowStockThreshold: update?.lowStockThreshold ?? create?.lowStockThreshold ?? 5,
  }));
  setMethod('stockMovement.create', async ({ data }: any) => ({ id: 'movement-fixture', ...data }));
  setMethod('stockAlert.updateMany', async () => ({ count: 3 }));
  setMethod('stockAlert.findUnique', async () => ({ id: 'alert-fixture', isRead: false }));
  setMethod('stockAlert.update', async ({ where, data }: any) => ({ id: where.id, ...data }));
  setMethod('auditLog.create', async () => ({ id: 'audit-fixture' }));

  const movement = await fetch(`${baseUrl}/stock/movements`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'admin' },
    body: JSON.stringify({ itemId: itemFixture.id, reason: 'purchase', quantityDelta: 2 }),
  });
  assert.equal(movement.status, 201);
  assert.equal((await movement.json() as any).movement.id, 'movement-fixture');

  const threshold = await fetch(`${baseUrl}/stock/${itemFixture.id}/threshold`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', 'x-test-role': 'admin' },
    body: JSON.stringify({ lowStockThreshold: 7 }),
  });
  assert.equal(threshold.status, 200);

  const one = await fetch(`${baseUrl}/alerts/22222222-2222-4222-8222-222222222222/read`, {
    method: 'POST', headers: { 'x-test-role': 'admin' },
  });
  assert.equal(one.status, 200);
  assert.deepEqual(await one.json(), { id: '22222222-2222-4222-8222-222222222222', isRead: true });

  const all = await fetch(`${baseUrl}/alerts/read-all`, {
    method: 'POST', headers: { 'x-test-role': 'admin' },
  });
  assert.equal(all.status, 200);
  assert.deepEqual(await all.json(), { updated: 3 });
});

test('disabled maintenance allows Other Invoice create, edit, and void through mocked transaction callbacks', async () => {
  maintenanceEnabled = false;
  setMethod('appSetting.findUnique', async ({ where }: any) => {
    if (where.key === 'global_maintenance') return { value: { enabled: false } };
    if (where.key === 'other_invoice_settings') return { value: { salesPersonName: 'Synthetic Operator', prefix: 'TT' } };
    if (where.key === 'business_info') return { value: { name: 'Synthetic Business' } };
    return null;
  });
  const previousQueryRaw = db.$queryRaw;
  const itemId = itemFixture.id;
  const id = '22222222-2222-4222-8222-222222222222';
  let operation: 'create' | 'edit' | 'void' = 'create';
  const line = {
    itemId,
    quantity: 1,
    skuSnapshot: itemFixture.sku,
    nameEnSnapshot: itemFixture.nameEn,
    nameSiSnapshot: itemFixture.nameSi,
    unitCostSnapshot: new Prisma.Decimal('4.00'),
    marketPriceSnapshot: new Prisma.Decimal('8.00'),
    unitSellingPrice: new Prisma.Decimal('6.00'),
    lineTotal: new Prisma.Decimal('6.00'),
  };
  const previousInvoice = {
    id,
    invoiceNumber: 'INV-TT-0001',
    customerName: 'Synthetic Outlet',
    outletAddress: null,
    customerPhone: null,
    invoiceDate: new Date('2026-11-25T00:00:00.000Z'),
    subtotal: new Prisma.Decimal('6.00'),
    discountPercent: new Prisma.Decimal('0.00'),
    discountAmount: new Prisma.Decimal('0.00'),
    packingCharge: new Prisma.Decimal('0.00'),
    grandTotal: new Prisma.Decimal('6.00'),
    status: 'completed',
    businessName: 'Synthetic Business',
    businessAddress: null,
    businessSalesPersonName: 'Synthetic Operator',
    businessEmail: null,
    businessBankName: null,
    businessBankAccountHolderName: null,
    businessBankAccountNumber: null,
    businessBankBranch: null,
    businessPhone: null,
    createdBy: 'test-user',
    createdAt: new Date('2026-11-25T00:00:00.000Z'),
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    items: [line],
  };

  db.$queryRaw = async (strings: TemplateStringsArray) => {
    const sql = strings.join('');
    if (sql.includes('INSERT INTO public.other_invoice_counters')) return [{ last_number: 2n }];
    if (sql.includes('FROM public.other_invoices')) return [{ id, status: 'completed', invoiceNumber: previousInvoice.invoiceNumber }];
    if (sql.includes('SELECT item_id AS "itemId"')) return [{ itemId }];
    if (sql.includes('FROM public.items')) {
      return operation === 'create' ? [{ id: itemId }] : [{ id: itemId, is_active: true }];
    }
    if (sql.includes('FROM public.inventory')) return [{ item_id: itemId, quantity: 20, low_stock_threshold: 5 }];
    return [];
  };
  setMethod('item.findMany', async () => [itemFixture]);
  setMethod('otherInvoice.findUnique', async () => previousInvoice);
  setMethod('otherInvoice.create', async ({ data }: any) => ({ ...previousInvoice, ...data, id, status: 'completed', items: [line] }));
  setMethod('otherInvoice.update', async ({ data }: any) => ({ ...previousInvoice, ...data, items: [line] }));
  setMethod('otherInvoiceItem.findMany', async () => [line]);
  setMethod('otherInvoiceItem.deleteMany', async () => ({ count: 1 }));
  setMethod('otherInvoiceItem.createMany', async () => ({ count: 1 }));
  setMethod('inventory.updateMany', async () => ({ count: 1 }));
  setMethod('inventory.findUniqueOrThrow', async () => ({ itemId, quantity: 19, lowStockThreshold: 5 }));
  setMethod('stockMovement.create', async () => ({ id: 'movement-fixture' }));
  setMethod('stockAlert.updateMany', async () => ({ count: 0 }));
  setMethod('stockAlert.findFirst', async () => null);
  setMethod('stockAlert.create', async () => ({ id: 'alert-fixture' }));
  setMethod('auditLog.create', async () => ({ id: 'audit-fixture' }));

  try {
    operation = 'create';
    const created = await fetch(`${baseUrl}/other-invoices`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'admin' },
      body: JSON.stringify({ invoiceDate: '2026-11-26', items: [{ itemId, quantity: 1 }] }),
    });
    assert.equal(created.status, 201, await created.text());

    operation = 'edit';
    const edited = await fetch(`${baseUrl}/other-invoices/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', 'x-test-role': 'admin' },
      body: JSON.stringify({ invoiceDate: '2026-11-26', items: [{ itemId, quantity: 2 }], expectedRevision: getOtherInvoiceRevision(previousInvoice) }),
    });
    assert.equal(edited.status, 200, await edited.text());

    operation = 'void';
    const voidResponse = await fetch(`${baseUrl}/other-invoices/${id}/void`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'admin' },
      body: JSON.stringify({ reason: 'Synthetic validation path' }),
    });
    const voidBody = await voidResponse.json();
    assert.equal(voidResponse.status, 200, JSON.stringify(voidBody));
    assert.deepEqual(voidBody, { ok: true });
  } finally {
    db.$queryRaw = previousQueryRaw;
  }
});

test('disabled maintenance preserves the existing authorized sale void callback behavior', async () => {
  maintenanceEnabled = false;
  setMethod('sale.findUnique', async () => saleFixture);
  const response = await fetch(`${baseUrl}/sales/${saleFixture.id}/void`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'admin' },
    body: JSON.stringify({ reason: 'Synthetic transaction test' }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(body, { ok: true });
});

test('existing company authorization denial remains before the maintenance transaction gate', async () => {
  maintenanceEnabled = false;
  maintenanceGateStatements.length = 0;
  const response = await fetch(`${baseUrl}/sales`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'user', 'x-test-company': 'deny' },
    body: JSON.stringify({
      companyId: saleFixture.companyId,
      studentId: '33333333-3333-4333-8333-333333333333',
      items: [{ itemId: itemFixture.id, quantity: 1 }],
      packingCharge: 0,
    }),
  });
  assert.equal(response.status, 403);
  assert.equal(maintenanceGateStatements.length, 0);
});

test('actual sale-with-student response also strips nested internal cost fields', async () => {
  const response = await fetch(`${baseUrl}/sales/with-student`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'user' },
    body: JSON.stringify({
      companyId: saleFixture.companyId,
      student: { mode: 'existing', studentId: '33333333-3333-4333-8333-333333333333' },
      items: [{ itemId: itemFixture.id, quantity: 2 }], packingCharge: 1.25,
    }),
  });
  const body = await response.json() as any;
  assert.equal(response.status, 201, JSON.stringify(body));
  assert.equal(body.grandTotal, decimalJson('13.25'));
  assert.equal(body.subtotal, decimalJson('12.00'));
  assert.equal(body.packingCharge, decimalJson('1.25'));
  assert.equal(body.createdAt, saleCreatedAt.toISOString());
  assert.equal(body.completedAt, saleCompletedAt.toISOString());
  assert.equal(body.items[0].unitPrice, decimalJson('6.00'));
  assert.equal(body.items[0].lineTotal, decimalJson('12.00'));
  assert.equal(body.items[0].unitMarketPrice, decimalJson('8.00'));
  assert.equal('unitCost' in body.items[0], false);
  assert.equal('marketPrice' in body.items[0].item, false);
});

test('actual sale edit response preserves bill totals and historical market comparison without cost snapshots', async () => {
  setMethod('sale.findUnique', async () => saleFixture);
  setMethod('student.findFirst', async () => null);
  setMethod('item.findMany', async () => [itemFixture]);
  const response = await fetch(`${baseUrl}/sales/${saleFixture.id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'x-test-role': 'user' },
    body: JSON.stringify({
      expectedRevision: getSaleEditRevision(saleFixture as any),
      packingCharge: 1.25,
      items: [{ itemId: itemFixture.id, quantity: 2, unitPrice: 6 }],
    }),
  });
  const body = await response.json() as any;
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.grandTotal, decimalJson('13.25'));
  assert.equal(body.subtotal, decimalJson('12.00'));
  assert.equal(body.packingCharge, decimalJson('1.25'));
  assert.equal(body.createdAt, saleCreatedAt.toISOString());
  assert.equal(body.completedAt, saleCompletedAt.toISOString());
  assert.equal(body.items[0].unitPrice, decimalJson('6.00'));
  assert.equal(body.items[0].lineTotal, decimalJson('12.00'));
  assert.equal(body.items[0].unitMarketPrice, decimalJson('8.00'));
  assert.equal(Number(body.grandTotal), 13.25);
  assert.equal(new Date(body.createdAt).toISOString(), saleCreatedAt.toISOString());
  assert.equal('unitCost' in body.items[0], false);
  assert.equal('costPrice' in body.items[0].item, false);
});

test('stock, alert, and audit HTTP responses omit unused financial data recursively', async () => {
  setMethod('item.findMany', async (args: any) => [project(itemFixture, args.select)]);
  const stockResponse = await get('/stock', { 'x-test-role': 'user' });
  const stockBody = await stockResponse.json() as any[];
  assert.equal(stockBody[0].inventory.quantity, 12);
  assert.equal('costPrice' in stockBody[0], false);
  assert.equal('sellingPrice' in stockBody[0], false);

  setMethod('item.findMany', async (args: any) => [project({ ...itemFixture, inventory: { ...itemFixture.inventory, quantity: 2 } }, args.select)]);
  setMethod('stockAlert.findMany', async () => []);
  const alertResponse = await get('/alerts/low-stock', { 'x-test-role': 'user' });
  const alertBody = await alertResponse.json() as any;
  assert.equal(alertBody.items.length, 1);
  assert.equal('costPrice' in alertBody.items[0], false);
  assert.equal('sellingPrice' in alertBody.items[0], false);

  setMethod('auditLog.findMany', async () => [{ id: 'log', action: 'item.update', details: { itemId: 'i', nested: [{ costPrice: 4, quantity: 2 }] } }]);
  setMethod('auditLog.count', async () => 1);
  const auditResponse = await get('/audit', { 'x-test-role': 'admin' });
  const auditBody = await auditResponse.json() as any;
  assert.deepEqual(auditBody.items[0].details, { itemId: 'i', nested: [{ quantity: 2 }] });
  const privileged = await get('/audit', { 'x-test-role': 'admin', 'x-test-finance': 'allow' });
  assert.equal((await privileged.json() as any).items[0].details.nested[0].costPrice, 4);
});

test('actual Other Invoice edit response omits cost snapshots but retains saved selling and market snapshots', async () => {
  const invoice = {
    id: '55555555-5555-4555-8555-555555555555', invoiceNumber: 'OI-1', customerName: 'Customer',
    outletAddress: null, customerPhone: null, invoiceDate: new Date('2026-01-01T00:00:00Z'),
    subtotal: '12.00', discountPercent: '0.00', discountAmount: '0.00', packingCharge: '0.00', grandTotal: '12.00',
    status: 'completed', businessName: 'Business', businessAddress: null, businessSalesPersonName: null,
    businessEmail: null, businessBankName: null, businessBankAccountHolderName: null, businessBankAccountNumber: null,
    businessBankBranch: null, businessPhone: null, createdBy: 'user-id', createdAt: new Date(),
    voidedAt: null, voidedBy: null, voidReason: null,
    items: [{ id: 'line', invoiceId: 'invoice', itemId: 'item-id', skuSnapshot: '01', nameEnSnapshot: 'Pen',
      nameSiSnapshot: 'පෑන', quantity: 2, marketPriceSnapshot: '8.00', unitCostSnapshot: '2.00',
      unitSellingPrice: '6.00', lineTotal: '12.00', item: { isActive: true, inventory: { quantity: 8 } } }],
  };
  setMethod('otherInvoice.findUnique', async () => invoice);
  const response = await get('/other-invoices/55555555-5555-4555-8555-555555555555/edit', { 'x-test-role': 'admin' });
  const body = await response.json() as any;
  assert.equal(response.status, 200);
  assert.equal('unitCostSnapshot' in body.items[0], false);
  assert.equal(body.items[0].unitSellingPrice, '6.00');
  assert.equal(body.items[0].marketPriceSnapshot, '8.00');
  assert.equal(body.items[0].stockQuantity, 8);
});

test('report HTTP responses enforce role plus effective finance access for items and stock valuations', async () => {
  setMethod('userCompany.findMany', async () => [{ companyId: 'company-id' }]);
  setMethod('saleItem.findMany', async () => [{ itemId: 'item-id', quantity: 2, lineTotal: '12.00', unitCost: '2.00', item: { id: 'item-id', sku: '01', nameEn: 'Pen', nameSi: 'පෑන' } }]);
  for (const [role, finance] of [['admin', ''], ['user', 'allow'], ['viewer', ''], ['admin', 'allow'], ['superadmin', 'allow']]) {
    const response = await get('/reports/items?from=2026-01-01&to=2026-01-31', { 'x-test-role': role, 'x-test-reports': 'allow', ...(finance ? { 'x-test-finance': finance } : {}) });
    const body = await response.json() as any;
    const shouldSee = (role === 'admin' || role === 'superadmin') && finance === 'allow';
    assert.equal('revenue' in body.rows[0], shouldSee, `${role} finance=${finance}`);
    assert.equal('cost' in body.rows[0], shouldSee);
  }

  const salesByCompanyDenied = await get('/reports/sales-by-company?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'admin', 'x-test-reports': 'allow' });
  const salesByCompanyBody = await salesByCompanyDenied.json() as any;
  assert.equal('totalRevenue' in salesByCompanyBody.totals, false);
  assert.equal('avgSaleValue' in salesByCompanyBody.rows[0], false);
  const exportDenied = await get('/reports/export/sales-by-company/pdf?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'admin', 'x-test-reports': 'allow' });
  assert.equal(exportDenied.status, 403);
  const itemExportDenied = await get('/reports/export/items?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'user', 'x-test-finance': 'allow' });
  assert.equal(itemExportDenied.status, 403);
  const itemExportAllowed = await get('/reports/export/items?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'admin', 'x-test-finance': 'allow' });
  assert.equal(itemExportAllowed.status, 200);
  const exportAllowed = await get('/reports/export/sales-by-company/pdf?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'admin', 'x-test-reports': 'allow', 'x-test-finance': 'allow' });
  assert.equal(exportAllowed.status, 200);
  assert.equal(exportAllowed.headers.get('content-type'), 'application/pdf');
  const excelAllowed = await get('/reports/export/sales-by-company/excel?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'superadmin', 'x-test-reports': 'allow', 'x-test-finance': 'allow' });
  assert.equal(excelAllowed.status, 200);
  assert.match(excelAllowed.headers.get('content-type') ?? '', /spreadsheetml/);
  const userGrantedFinance = await get('/reports/export/sales-by-company/pdf?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'user', 'x-test-reports': 'allow', 'x-test-finance': 'allow' });
  assert.equal(userGrantedFinance.status, 403);
  const companyDenied = await get('/reports/export/sales/11111111-1111-4111-8111-111111111111?from=2026-01-01&to=2026-01-31', { 'x-test-role': 'admin', 'x-test-reports': 'allow', 'x-test-finance': 'allow', 'x-test-company': 'deny' });
  assert.equal(companyDenied.status, 403);

  setMethod('item.findMany', async (args: any) => [project(itemFixture, args.select)]);
  const stockDenied = await get('/reports/stock', { 'x-test-role': 'user', 'x-test-reports': 'allow' });
  const stockDeniedBody = await stockDenied.json() as any;
  assert.equal('stockValueAtCost' in stockDeniedBody.rows[0], false);
  const stockAllowed = await get('/reports/stock', { 'x-test-role': 'admin', 'x-test-finance': 'allow' });
  const stockAllowedBody = await stockAllowed.json() as any;
  assert.equal('stockValueAtCost' in stockAllowedBody.rows[0], true);
});

test('Profit Report preserves financial output and starts its four independent reads together', async () => {
  const calls: string[] = [];
  let saleItemArgs: any;
  let activeReads = 0;
  let maxConcurrentReads = 0;
  const read = async <T>(name: string, execute: () => T): Promise<T> => {
    calls.push(name);
    activeReads += 1;
    maxConcurrentReads = Math.max(maxConcurrentReads, activeReads);
    try {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 2));
      return execute();
    } finally {
      activeReads -= 1;
    }
  };
  setMethod('saleItem.findMany', async (args: any) => {
    saleItemArgs = args;
    return read('saleItem.findMany', () => [
      { quantity: 2, unitCost: '3.10', lineTotal: '8.00' },
      { quantity: 1, unitCost: '4.25', lineTotal: '6.50' },
    ]);
  });
  setMethod('sale.aggregate', async (args: any) => {
    return read('sale.aggregate', () => {
      assert.equal(args.where.status, 'completed');
      return { _sum: { packingCharge: '1.75' }, _count: 2 };
    });
  });
  setMethod('salaryEntry.aggregate', async (args: any) => {
    return read('salaryEntry.aggregate', () => {
      assert.equal(args.where.status, 'paid');
      return { _sum: { amount: '2.00' }, _count: 1 };
    });
  });
  setMethod('expense.aggregate', async (args: any) => {
    return read('expense.aggregate', () => {
      assert.equal(args.where.status, 'recorded');
      return { _sum: { amount: '0.50' }, _count: 1 };
    });
  });

  const response = await get('/reports/profit?from=2026-01-01&to=2026-01-31', {
    'x-test-role': 'admin', 'x-test-finance': 'allow',
  });
  const body = await response.json() as any;
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(calls, ['saleItem.findMany', 'sale.aggregate', 'salaryEntry.aggregate', 'expense.aggregate']);
  assert.equal(maxConcurrentReads, 4);
  assert.deepEqual(saleItemArgs.select, { quantity: true, unitCost: true, lineTotal: true });
  assert.equal('unitPrice' in saleItemArgs.select, false);
  assert.equal(body.itemsRevenue, 14.5);
  assert.equal(body.cogs, 10.45);
  assert.equal(body.grossProfit, 4.05);
  assert.equal(body.packingRevenue, 1.75);
  assert.equal(body.salaryExpense, 2);
  assert.equal(body.otherExpenses, 0.5);
  assert.equal(body.operatingProfit, 3.3);
  assert.equal(body.salesCount, 2);
});

test('Item Performance selects financial sale-item values only for financially authorized roles', async () => {
  const saleItemFixture = [
    { itemId: 'item-a', quantity: 2, lineTotal: '8.00', unitCost: '3.00', item: { id: 'item-a', sku: '01', nameEn: 'Book A', nameSi: 'පොත A' } },
    { itemId: 'item-a', quantity: 1, lineTotal: '6.00', unitCost: '4.00', item: { id: 'item-a', sku: '01', nameEn: 'Book A', nameSi: 'පොත A' } },
    { itemId: 'item-b', quantity: 4, lineTotal: '0.00', unitCost: '2.00', item: { id: 'item-b', sku: '02', nameEn: 'Book B', nameSi: 'පොත B' } },
  ];
  const selections: any[] = [];
  setMethod('saleItem.findMany', async (args: any) => {
    selections.push(args.select);
    return saleItemFixture.map((row) => args.select.lineTotal
      ? row
      : { itemId: row.itemId, quantity: row.quantity, item: row.item });
  });

  const publicResponse = await get('/reports/items?from=2026-01-01&to=2026-01-31', {
    'x-test-role': 'user', 'x-test-reports': 'allow', 'x-test-finance': 'allow',
  });
  const publicBody = await publicResponse.json() as any;
  assert.equal(publicResponse.status, 200, JSON.stringify(publicBody));
  assert.deepEqual(selections[0], {
    itemId: true,
    quantity: true,
    item: { select: { sku: true, nameEn: true, nameSi: true } },
  });
  assert.deepEqual(publicBody.rows.map((row: any) => [row.itemId, row.quantity]), [['item-b', 4], ['item-a', 3]]);
  assert.deepEqual(publicBody.totals, { quantity: 7 });
  assert.equal('revenue' in publicBody.rows[0], false);
  assert.equal('cost' in publicBody.rows[0], false);

  const financeResponse = await get('/reports/items?from=2026-01-01&to=2026-01-31', {
    'x-test-role': 'admin', 'x-test-reports': 'allow', 'x-test-finance': 'allow',
  });
  const financeBody = await financeResponse.json() as any;
  assert.equal(financeResponse.status, 200, JSON.stringify(financeBody));
  assert.deepEqual(selections[1], {
    itemId: true,
    quantity: true,
    lineTotal: true,
    unitCost: true,
    item: { select: { sku: true, nameEn: true, nameSi: true } },
  });
  assert.deepEqual(financeBody.totals, { quantity: 7, revenue: 14, cost: 18, profit: -4 });
  assert.equal(financeBody.rows[0].itemId, 'item-a');
  assert.equal(financeBody.rows[0].profit, 4);
});

test.after(async () => {
  await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
});
