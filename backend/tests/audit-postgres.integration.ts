import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';

const url = process.env.AUDIT_DATABASE_URL;
if (!url || new URL(url).pathname !== '/bookshop_audit' ||
    !['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) {
  throw new Error('A separate, local bookshop_audit database is required');
}
process.env.DATABASE_URL = url;
process.env.PERMISSION_EVALUATOR_ENABLED = 'true';
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'a'.repeat(32);
process.env.TURNSTILE_SECRET_KEY = 'unused-in-integration-test';

const { prisma } = await import('../src/config/database.js');
const { app } = await import('../src/app.js');
const { PERMISSIONS } = await import('../src/middleware/authorize.js');

test('PostgreSQL audit regressions', async (t) => {
  assert.equal(await prisma.user.count(), 0, 'Use a freshly initialized disposable database');
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;

  const accounts = new Map<string, { id: string; token: string; roleId: number }>();
  for (const name of ['superadmin', 'admin', 'user', 'viewer']) {
    const role = await prisma.role.upsert({ where: { name }, create: { name }, update: {} });
    for (const username of name === 'superadmin' ? ['superadmin', 'backup-admin'] : [name]) {
      const account = await prisma.user.create({
        data: { username, roleId: role.id, displayName: username, passwordHash: 'unused' },
      });
      const token = randomUUID();
      await prisma.session.create({
        data: {
          userId: account.id, tokenHash: createHash('sha256').update(token).digest('hex'),
          expiresAt: new Date(Date.now() + 60_000 * 10),
        },
      });
      accounts.set(username, { id: account.id, token, roleId: role.id });
    }
  }

  const definitions = new Map<string, string>();
  for (const [key, roles] of Object.entries(PERMISSIONS)) {
    const [module, action] = key.split(':');
    const scope = module === 'students' || module === 'sales' ? 'company' : 'global';
    const isProtected = key === 'users:manage';
    const { id } = await prisma.permissionDefinition.create({ data: { key, module, action, scope, isProtected } });
    definitions.set(key, id);
    if (!isProtected) {
      await prisma.rolePermissionDefault.createMany({
        data: roles.map((name) => ({ roleId: accounts.get(name)!.roleId, permissionId: id, effect: 'allow' })),
      });
    }
  }

  function request(account: string, path: string, method = 'GET', body?: unknown) {
    return fetch(base + path, {
      method,
      headers: { Cookie: `session_token=${accounts.get(account)!.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  await t.test('effective actions reflect four roles and per-user allow and deny', async () => {
    for (const name of ['superadmin', 'admin', 'user', 'viewer']) {
      const res = await request(name, '/auth/me');
      assert.equal(res.status, 200);
      const { user } = await res.json();
      assert.deepEqual(user.permissions.sort(), Object.entries(PERMISSIONS)
        .filter(([key, roles]) => !/^(sales|students):/.test(key) && roles.includes(name))
        .map(([key]) => key).sort());
    }
    const permissionId = definitions.get('items:edit')!;
    await prisma.userPermissionAssignment.createMany({
      data: [
        { permissionId, userId: accounts.get('admin')!.id, effect: 'deny' },
        { permissionId, userId: accounts.get('viewer')!.id, effect: 'allow' },
      ],
    });
    const denied = await (await request('admin', '/auth/me')).json();
    const allowed = await (await request('viewer', '/auth/me')).json();
    assert(!denied.user.permissions.includes('items:edit'));
    assert(allowed.user.permissions.includes('items:edit'));
    assert.equal((await request('admin', '/items')).status, 403);
    assert.equal((await request('viewer', '/items')).status, 200);
  });

  await t.test('concurrent demotions retain one active superadmin', async () => {
    const responses = await Promise.all([
      request('superadmin', `/users/${accounts.get('backup-admin')!.id}`, 'PATCH', { roleName: 'admin' }),
      request('backup-admin', `/users/${accounts.get('superadmin')!.id}`, 'PATCH', { isActive: false }),
    ]);
    assert.equal(responses.filter((res) => res.status === 200).length, 1);
    assert([400, 401, 403].includes(responses.find((res) => res.status !== 200)!.status));
    assert.equal(await prisma.user.count({ where: { isActive: true, role: { name: 'superadmin' } } }), 1);
  });

  const active = await prisma.user.findFirstOrThrow({ where: { isActive: true, role: { name: 'superadmin' } } });
  const actor = active.username;
  const item = await prisma.item.create({
    data: { sku: 'AUDIT-STOCK', nameEn: 'Stock item', nameSi: 'Stock item', costPrice: 1, sellingPrice: 2,
      inventory: { create: { quantity: 10 } } },
  });

  await t.test('concurrent absolute adjustments reject a stale baseline and log the actual delta', async () => {
    const replies = await Promise.all([12, 14].map((quantity) => request(actor, '/stock/movements', 'POST', {
      itemId: item.id, quantity, expectedQuantity: 10, reason: 'adjustment',
    })));
    assert.deepEqual(replies.map((res) => res.status).sort(), [201, 409]);
    const { inventory } = await replies.find((res) => res.status === 201)!.json();
    const history = await prisma.stockMovement.findMany({ where: { itemId: item.id } });
    assert.equal(history.length, 1);
    assert.equal(history[0].quantityDelta, inventory.quantity - 10);
    assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { itemId: item.id } })).quantity, inventory.quantity);
  });

  await t.test('an absolute adjustment racing a relative movement preserves both write orders', async () => {
    const baseline = (await prisma.inventory.findUniqueOrThrow({ where: { itemId: item.id } })).quantity;
    const [absolute, relative] = await Promise.all([
      request(actor, '/stock/movements', 'POST', {
        itemId: item.id, quantity: baseline + 2, expectedQuantity: baseline, reason: 'adjustment',
      }),
      request(actor, '/stock/movements', 'POST', { itemId: item.id, quantityDelta: 1, reason: 'purchase' }),
    ]);
    assert.equal(relative.status, 201);
    assert([201, 409].includes(absolute.status));
    const inventory = await prisma.inventory.findUniqueOrThrow({ where: { itemId: item.id } });
    assert.equal(inventory.quantity, baseline + (absolute.status === 201 ? 3 : 1));
    const history = await prisma.stockMovement.aggregate({ where: { itemId: item.id }, _sum: { quantityDelta: true } });
    assert.equal(history._sum.quantityDelta, inventory.quantity - 10);
  });

  await t.test('failed audit insert rolls back a company mutation', async () => {
    await prisma.$executeRaw`ALTER TABLE audit_logs ADD CONSTRAINT audit_test_reject_company CHECK (action <> 'company.created')`;
    try {
      assert.equal((await request(actor, '/companies', 'POST', {
        code: 'AUDIT-ROLLBACK', name: 'Rollback',
      })).status, 500);
      assert.equal(await prisma.company.count({ where: { code: 'AUDIT-ROLLBACK' } }), 0);
    } finally {
      await prisma.$executeRaw`ALTER TABLE audit_logs DROP CONSTRAINT audit_test_reject_company`;
    }
  });

  await t.test('streaming export spans pages without duplicating sale totals', async () => {
    const company = await prisma.company.create({ data: { code: 'AUDIT', name: 'Audit company' } });
    const student = await prisma.student.create({
      data: { companyId: company.id, studentNumber: '1', barcode: '1', fullName: 'Audit student' },
    });
    const sale = await prisma.sale.create({
      data: { companyId: company.id, studentId: student.id, createdBy: active.id,
        saleNumber: 'INV-AUDIT-0001', status: 'completed', subtotal: 1002, packingCharge: 5,
        grandTotal: 1007, completedAt: new Date('2026-10-01T12:00:00Z') },
    });
    const items = await prisma.item.createManyAndReturn({
      data: Array.from({ length: 501 }, (_, index) => ({
        sku: `AUDIT-${index}`, nameEn: 'Item', nameSi: 'Item', costPrice: 1, sellingPrice: 2,
      })),
    });
    await prisma.saleItem.createMany({
      data: items.map(({ id }) => ({ saleId: sale.id, itemId: id, quantity: 1, unitCost: 1, unitPrice: 2, lineTotal: 2 })),
    });
    const response = await request(actor, '/exports/company-sales/download', 'POST', {
      companyId: company.id, from: '2026-10-01', to: '2026-10-01',
      selectedItemIds: items.map(({ id }) => id),
      columns: ['sku', 'quantity', 'lineTotal', 'packingCharge', 'grandTotal'],
    });
    assert.equal(response.status, 200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    const sheet = workbook.getWorksheet('Company Sales')!;
    assert.equal(sheet.rowCount, 502);
    assert.equal(sheet.getCell('E2').value, 1007);
    assert.equal(sheet.getCell('E502').value, null);
    assert.equal(sheet.getCell('C502').value, 2);
    const exported = new Set(Array.from({ length: 501 }, (_, index) => sheet.getCell(index + 2, 1).value));
    assert.deepEqual(exported, new Set(items.map(({ sku }) => sku)));
  });
});
