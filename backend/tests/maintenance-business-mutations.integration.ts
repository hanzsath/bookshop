import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { createServer } from 'node:http';
import express from 'express';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createMaintenanceModeMiddleware } from '../src/middleware/maintenance-mode.js';

const backend = resolve(import.meta.dirname, '..');
const databaseUrl = pathToFileURL(resolve(backend, 'src/config/database.ts')).href;
const authUrl = pathToFileURL(resolve(backend, 'src/middleware/authenticate.ts')).href;
const authorizeUrl = pathToFileURL(resolve(backend, 'src/middleware/authorize.ts')).href;
const companyPermissionUrl = pathToFileURL(resolve(backend, 'src/lib/company-permissions.ts')).href;
const companyAuthUrl = pathToFileURL(resolve(backend, 'src/middleware/authorize-company.ts')).href;
const roleAuthUrl = pathToFileURL(resolve(backend, 'src/middleware/authorize-role.ts')).href;

const ids = {
  actor: '11111111-1111-4111-8111-111111111111',
  target: '22222222-2222-4222-8222-222222222222',
  company: '33333333-3333-4333-8333-333333333333',
  item: '44444444-4444-4444-8444-444444444444',
  student: '55555555-5555-4555-8555-555555555555',
  employee: '66666666-6666-4666-8666-666666666666',
  salary: '77777777-7777-4777-8777-777777777777',
};

let mutationCalls = 0;
const gateCalls: string[] = [];
const mutationOperations: string[] = [];
let maintenanceEnabled = true;
let settingsAuthorized = true;
let failAuditWrites = false;
const mutationMethods = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany']);
const modelNames = [
  'appSetting', 'item', 'inventory', 'stockMovement', 'auditLog', 'student', 'company',
  'employee', 'employeeAttendance', 'salaryEntry', 'user', 'role', 'session', 'permissionDefinition',
  'userPreference',
  'rolePermissionDefault', 'userPermissionAssignment', 'userCompany', 'userCompanyPermission',
  'otherInvoice', 'otherInvoiceItem', 'sale', 'saleItem', 'stockAlert',
];
const db: Record<string, any> = {};
for (const model of modelNames) {
  db[model] = new Proxy({}, {
    get: (_target, method: string) => async (...args: any[]) => {
      if (mutationMethods.has(method)) {
        mutationCalls += 1;
        mutationOperations.push(`${model}.${method}`);
      }
      if (model === 'auditLog' && method === 'create' && failAuditWrites) {
        throw new Error('synthetic audit failure');
      }
      if (model === 'appSetting' && method === 'findUnique') {
        return args[0]?.where?.key === 'global_maintenance' ? { value: { enabled: maintenanceEnabled } } : null;
      }
      if (model === 'appSetting' && method === 'upsert') return { value: args[0].update.value ?? args[0].create.value };
      if (model === 'userPreference' && method === 'upsert') return { value: args[0].update.value ?? args[0].create.value };
      if (method === 'findMany') {
        if (model === 'employee' && args[0]?.where?.isActive) return [{ id: ids.employee }];
        return [];
      }
      if (method === 'count') return 0;
      if (method === 'findUnique' || method === 'findFirst') {
        if (model === 'company') return { id: ids.company, code: 'SYN', name: 'Synthetic', isActive: true, _count: { students: 0 } };
        if (model === 'item') return { id: ids.item, sku: 'SYN-1', isActive: true, inventory: { quantity: 0 } };
        if (model === 'student') return { id: ids.student, companyId: ids.company, studentNumber: 'S-1', isActive: true, company: { id: ids.company, code: 'SYN' } };
        if (model === 'employee') return { id: ids.employee, isActive: true, _count: { salaries: 0, attendance: 0 } };
        if (model === 'salaryEntry') return { id: ids.salary, status: 'unpaid', employeeId: ids.employee };
        if (model === 'role') {
          const name = args[0]?.where?.name ?? 'user';
          return { id: name === 'superadmin' ? 1 : 2, name };
        }
        if (model === 'permissionDefinition') return { id: 'synthetic-permission', key: 'sales:create', module: 'sales', action: 'create', scope: 'global', isProtected: false, isActive: true };
        if (model === 'user') {
          const actor = args[0]?.where?.id === ids.actor;
          const name = actor ? 'superadmin' : 'user';
          return { id: actor ? ids.actor : ids.target, username: actor ? 'synthetic-admin' : 'synthetic', displayName: 'Synthetic User', isActive: true, roleId: actor ? 1 : 2, role: { id: actor ? 1 : 2, name } };
        }
        return null;
      }
      if (mutationMethods.has(method)) {
        if (method === 'updateMany' || method === 'deleteMany') return { count: 1 };
        return { id: 'synthetic-result', ...(args[0]?.data ?? {}) };
      }
      if (model === 'appSetting' && method === '$executeRaw') {
        const sql = String(args[0] ?? '');
        gateCalls.push(sql);
        return 1;
      }
      return { id: 'synthetic-result', count: 1, value: { enabled: true } };
    },
  });
}
db.$executeRaw = async (strings: TemplateStringsArray) => {
  const sql = strings.join('').replace(/\s+/g, ' ').trim();
  gateCalls.push(sql);
  return 1;
};
db.$transaction = async (operation: ((tx: unknown) => Promise<unknown>) | Promise<unknown>[]) =>
  Array.isArray(operation) ? Promise.all(operation) : operation(db);

mock.module(databaseUrl, { exports: { prisma: db } });
mock.module(authUrl, { exports: {
  authenticate: (req: any, _res: any, next: any) => {
    const role = req.get('x-test-role') ?? 'superadmin';
    req.user = { id: ids.actor, username: 'synthetic-admin', displayName: 'Synthetic Admin', role };
    next();
  },
  AuthRequest: class {},
} });
mock.module(authorizeUrl, { exports: {
  authorize: () => (_req: any, res: any, next: any) => settingsAuthorized ? next() : res.status(403).json({ error: 'Forbidden' }),
  checkGlobalPermission: async () => ({ allowed: true }),
} });
mock.module(companyPermissionUrl, { exports: {
  hasCompanyPermission: async () => true,
  COMPANY_OVERRIDEABLE_PERMISSIONS: ['students:view', 'students:edit', 'sales:create', 'sales:edit', 'sales:void'],
} });
mock.module(companyAuthUrl, { exports: { authorizeCompany: () => (_req: any, _res: any, next: any) => next() } });
mock.module(roleAuthUrl, { exports: { authorizeRole: () => (_req: any, _res: any, next: any) => next() } });
process.env.PERMISSION_MANAGEMENT_ENABLED = 'true';

const [items, students, companies, employees, salaries, attendance, users, permissions, settings, errorHandler] = await Promise.all([
  import('../src/modules/items/routes.ts'),
  import('../src/modules/students/routes.ts'),
  import('../src/modules/companies/routes.ts'),
  import('../src/modules/employees/routes.ts'),
  import('../src/modules/salaries/routes.ts'),
  import('../src/modules/attendance/routes.ts'),
  import('../src/modules/users/routes.ts'),
  import('../src/modules/permissions/routes.ts'),
  import('../src/modules/settings/routes.ts'),
  import('../src/middleware/error-handler.ts'),
]);

const app = express();
app.use(express.json());
app.use(createMaintenanceModeMiddleware(
  (args) => db.appSetting.findUnique(args),
  (req: any, _res: any, next: any) => {
    const role = req.get('x-test-role') ?? 'superadmin';
    req.user = { id: ids.actor, username: 'synthetic-admin', displayName: 'Synthetic Admin', role };
    next();
  },
));
app.use('/api/items', items.default);
app.use('/api/students', students.default);
app.use('/api/companies', companies.default);
app.use('/api/employees', employees.default);
app.use('/api/salaries', salaries.default);
app.use('/api/attendance', attendance.default);
app.use('/api/users', users.default);
app.use('/api/permissions', permissions.default);
app.use('/api/settings', settings.default);
app.use(errorHandler.errorHandler);
const server = createServer(app);
await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Mock HTTP server did not bind');
const baseUrl = `http://127.0.0.1:${address.port}/api`;

test('central maintenance middleware blocks the remaining business mutation routes before persistent writes', async () => {
  maintenanceEnabled = true;
  mutationCalls = 0;
  gateCalls.length = 0;
  mutationOperations.length = 0;
  const userId = ids.target;
  const companyPermissions = {
    'students:view': 'inherit', 'students:edit': 'inherit', 'sales:create': 'inherit',
    'sales:edit': 'inherit', 'sales:void': 'inherit',
  };
  const requests: Array<{ method: string; path: string; body?: unknown }> = [
    { method: 'POST', path: '/items', body: { sku: 'SYN-1', nameEn: 'Synthetic Item', nameSi: 'භාණ්ඩය', costPrice: 1, sellingPrice: 2 } },
    { method: 'PATCH', path: `/items/${ids.item}`, body: { nameEn: 'Updated Synthetic Item' } },
    { method: 'DELETE', path: `/items/${ids.item}` },
    { method: 'POST', path: '/students', body: { companyId: ids.company, studentNumber: 'S-1', barcode: 'B-1' } },
    { method: 'PATCH', path: `/students/${ids.student}`, body: { fullName: 'Synthetic Student' } },
    { method: 'POST', path: '/companies', body: { code: 'SYN', name: 'Synthetic Company' } },
    { method: 'PATCH', path: `/companies/${ids.company}`, body: { name: 'Synthetic Company Updated' } },
    { method: 'DELETE', path: `/companies/${ids.company}` },
    { method: 'POST', path: '/employees', body: { employeeNumber: 'E-1', fullName: 'Synthetic Employee' } },
    { method: 'PATCH', path: `/employees/${ids.employee}`, body: { fullName: 'Synthetic Employee Updated' } },
    { method: 'DELETE', path: `/employees/${ids.employee}` },
    { method: 'POST', path: '/salaries', body: { employeeId: ids.employee, salaryPeriod: '2026-11', fullDays: 1, halfDays: 0, garmentDays: 0, fullDayRate: 100, halfDayRate: 50, garmentDayRate: 30, bonus: 0 } },
    { method: 'PATCH', path: `/salaries/${ids.salary}/status`, body: { status: 'paid' } },
    { method: 'DELETE', path: `/salaries/${ids.salary}` },
    { method: 'PUT', path: '/attendance/bulk', body: { month: '2026-11', entries: [{ employeeId: ids.employee, date: '2026-11-01', status: 'FULL_DAY' }] } },
    { method: 'POST', path: '/users', body: { username: 'synthetic-user', password: 'synthetic-password', displayName: 'Synthetic User', roleName: 'user' } },
    { method: 'PATCH', path: `/users/${userId}`, body: { displayName: 'Updated Synthetic User' } },
    { method: 'POST', path: `/users/${userId}/password`, body: { password: 'synthetic-password-2' } },
    { method: 'DELETE', path: `/users/${userId}` },
    { method: 'PUT', path: `/permissions/${userId}/companies/${ids.company}`, body: { access: true, permissions: companyPermissions } },
    { method: 'PUT', path: '/permissions/roles/user/defaults/sales:create', body: { effect: 'allow' } },
    { method: 'DELETE', path: '/permissions/roles/user/defaults/sales:create' },
    { method: 'PUT', path: `/permissions/users/${userId}/assignments/sales:create`, body: { effect: 'deny' } },
    { method: 'DELETE', path: `/permissions/users/${userId}/assignments/sales:create` },
    { method: 'PATCH', path: '/settings/business', body: { name: 'Synthetic Business' } },
    { method: 'PATCH', path: '/settings/packing', body: { packingCharge: 12.5 } },
    { method: 'PATCH', path: '/settings/other-invoices', body: { prefix: 'SYN' } },
    { method: 'PATCH', path: '/settings/preferences', body: { itemView: 'grid', itemsPerRow: 4 } },
  ];

  for (const request of requests) {
    const response = await fetch(`${baseUrl}${request.path}`, {
      method: request.method,
      headers: { 'content-type': 'application/json' },
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
    });
    const body = await response.json() as any;
    assert.equal(response.status, 503, `${request.method} ${request.path}: ${JSON.stringify(body)}`);
    assert.equal(body.code, 'MAINTENANCE_MODE', `${request.method} ${request.path}`);
  }

  assert.equal(gateCalls.length, 0, 'middleware blocks requests without transaction locks');
  assert.equal(mutationCalls, 0, 'maintenance rejection must precede persistent delegate calls');
});

test('maintenance-disabled password, permission, attendance, and settings transactions retain successful paths', async () => {
  maintenanceEnabled = false;
  mutationCalls = 0;
  gateCalls.length = 0;
  mutationOperations.length = 0;
  const userId = ids.target;
  const companyPermissions = {
    'students:view': 'grant', 'students:edit': 'inherit', 'sales:create': 'inherit',
    'sales:edit': 'inherit', 'sales:void': 'inherit',
  };
  const requests: Array<{ method: string; path: string; body?: unknown }> = [
    { method: 'POST', path: `/users/${userId}/password`, body: { password: 'synthetic-password-2' } },
    { method: 'PUT', path: `/permissions/${userId}/companies/${ids.company}`, body: { access: true, permissions: companyPermissions } },
    { method: 'PUT', path: '/permissions/roles/user/defaults/sales:create', body: { effect: 'allow' } },
    { method: 'PUT', path: `/permissions/users/${userId}/assignments/sales:create`, body: { effect: 'deny' } },
    { method: 'DELETE', path: `/permissions/users/${userId}/assignments/sales:create` },
    { method: 'PUT', path: '/attendance/bulk', body: { month: '2026-11', entries: [{ employeeId: ids.employee, date: '2026-11-01', status: 'FULL_DAY' }] } },
    { method: 'PATCH', path: '/settings/business', body: { name: 'Synthetic Business' } },
    { method: 'PATCH', path: '/settings/packing', body: { packingCharge: 12.5 } },
    { method: 'PATCH', path: '/settings/other-invoices', body: { prefix: 'SYN' } },
    { method: 'PATCH', path: '/settings/preferences', body: { itemView: 'grid', itemsPerRow: 4 } },
  ];

  for (const request of requests) {
    const response = await fetch(`${baseUrl}${request.path}`, {
      method: request.method,
      headers: { 'content-type': 'application/json' },
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
    });
    const responseText = await response.text();
    assert.ok(response.status >= 200 && response.status < 300, `${request.method} ${request.path}: ${response.status} ${responseText}`);
    if (request.path === '/settings/business') {
      assert.deepEqual(JSON.parse(responseText), {
        name: 'Synthetic Business', tagline: null, address: null, phone: null, email: null,
      });
    } else if (request.path === '/settings/packing') {
      assert.deepEqual(JSON.parse(responseText), { packingCharge: 12.5 });
    } else if (request.path === '/settings/other-invoices') {
      assert.deepEqual(JSON.parse(responseText), {
        prefix: 'SYN', salesPersonName: null, businessEmail: null, bankName: null,
        bankAccountHolderName: null, bankAccountNumber: null, bankBranch: null, businessPhone: null,
      });
    }
  }
  assert.equal(gateCalls.length, 0, 'maintenance-disabled paths use their original transaction behavior');
  assert.ok(mutationOperations.includes('user.update'));
  assert.ok(mutationOperations.includes('session.deleteMany'));
  assert.ok(mutationOperations.includes('employeeAttendance.upsert'));
  assert.ok(mutationOperations.includes('userCompany.upsert'));
  assert.ok(mutationOperations.includes('rolePermissionDefault.upsert'));
  assert.ok(mutationOperations.includes('userPermissionAssignment.upsert'));
  assert.ok(mutationOperations.includes('userPreference.upsert'));
  assert.ok(mutationOperations.filter((operation) => operation === 'auditLog.create').length >= 4);
  maintenanceEnabled = true;
});

test('settings authorization and validation fail before persistent writes', async () => {
  maintenanceEnabled = false;
  gateCalls.length = 0;
  settingsAuthorized = false;
  const denied = await fetch(`${baseUrl}/settings/business`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Synthetic Business' }),
  });
  assert.equal(denied.status, 403);
  settingsAuthorized = true;
  const invalid = await fetch(`${baseUrl}/settings/business`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: '' }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(gateCalls.length, 0);
  maintenanceEnabled = true;
});

test('settings audit failures reject all three owning callbacks after their upsert attempt', async () => {
  maintenanceEnabled = false;
  failAuditWrites = true;
  gateCalls.length = 0;
  mutationOperations.length = 0;
  const requests = [
    { path: '/settings/business', body: { name: 'Synthetic Business' } },
    { path: '/settings/packing', body: { packingCharge: 12.5 } },
    { path: '/settings/other-invoices', body: { prefix: 'SYN' } },
  ];
  try {
    for (const request of requests) {
      const response = await fetch(`${baseUrl}${request.path}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request.body),
      });
      assert.equal(response.status, 500, `${request.path} must not return success after audit failure`);
    }
  assert.equal(gateCalls.length, 0, 'settings updates use ordinary atomic transactions');
    assert.deepEqual(mutationOperations, requests.flatMap(() => ['appSetting.upsert', 'auditLog.create']));
  } finally {
    failAuditWrites = false;
    maintenanceEnabled = true;
  }
});

after(async () => new Promise<void>((resolveClose) => server.close(() => resolveClose())));
