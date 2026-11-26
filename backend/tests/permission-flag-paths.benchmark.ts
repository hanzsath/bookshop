import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const calls: Record<string, number> = {};
let assignmentEffect: string | null = null;
let companyEffect: string | null = null;
const count = (key: string) => { calls[key] = (calls[key] ?? 0) + 1; };
const db: Record<string, any> = {
  user: { findUnique: async () => { count('user.findUnique'); return { id: 'user-1', isActive: true, roleId: 2, role: { name: 'admin' } }; } },
  permissionDefinition: { findUnique: async ({ where }: any) => {
    count('permissionDefinition.findUnique');
    const companyScoped = ['students:view', 'students:edit', 'sales:create', 'sales:edit', 'sales:void'].includes(where.key);
    return { id: `permission-${where.key}`, key: where.key, scope: companyScoped ? 'company' : 'global', isProtected: false, isActive: true };
  } },
  userPermissionAssignment: { findUnique: async () => { count('userPermissionAssignment.findUnique'); return assignmentEffect ? { effect: assignmentEffect } : null; } },
  rolePermissionDefault: { findUnique: async () => { count('rolePermissionDefault.findUnique'); return { effect: 'allow' }; } },
  company: { findUnique: async () => { count('company.findUnique'); return { isActive: true }; } },
  userCompany: {
    findMany: async () => { count('userCompany.findMany'); return [{ companyId }]; },
    findUnique: async () => { count('userCompany.findUnique'); return { permissions: companyEffect ? [{ effect: companyEffect }] : [] }; },
  },
};

const backend = resolve(import.meta.dirname, '..');
mock.module(pathToFileURL(resolve(backend, 'src/config/database.ts')).href, { exports: { prisma: db } });

const [{ checkGlobalPermission }, { hasCompanyPermission }] = await Promise.all([
  import('../src/middleware/authorize.ts'),
  import('../src/lib/company-permissions.ts'),
]);

function reset() { for (const key of Object.keys(calls)) delete calls[key]; }

test('permission feature-flag branches preserve decisions and use their configured lookup paths', async (t) => {
  const previous = process.env.PERMISSION_EVALUATOR_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.PERMISSION_EVALUATOR_ENABLED;
    else process.env.PERMISSION_EVALUATOR_ENABLED = previous;
  });

  process.env.PERMISSION_EVALUATOR_ENABLED = 'false';
  reset();
  assert.equal((await checkGlobalPermission('user-1', 'admin', 'reports:view')).allowed, true);
  assert.equal(Object.keys(calls).length, 0);
  assert.equal(await hasCompanyPermission({ userId: 'user-1', role: 'admin', companyId, permission: 'students:view' }), true);
  assert.deepEqual(calls, { 'company.findUnique': 1, 'userCompany.findUnique': 1 });

  process.env.PERMISSION_EVALUATOR_ENABLED = 'true';
  reset();
  assignmentEffect = null;
  companyEffect = null;
  assert.equal((await checkGlobalPermission('user-1', 'admin', 'reports:view')).allowed, true);
  assert.deepEqual(calls, {
    'user.findUnique': 1,
    'permissionDefinition.findUnique': 1,
    'userPermissionAssignment.findUnique': 1,
    'rolePermissionDefault.findUnique': 1,
  });

  reset();
  companyEffect = 'deny';
  assert.equal(await hasCompanyPermission({ userId: 'user-1', role: 'admin', companyId, permission: 'students:view' }), false);
  assert.deepEqual(calls, {
    'user.findUnique': 1,
    'permissionDefinition.findUnique': 1,
    'company.findUnique': 1,
    'userCompany.findUnique': 1,
  });
  companyEffect = null;
});
