import test from 'node:test';
import assert from 'node:assert/strict';
import { createPermissionEvaluator, type PermissionDataSource } from '../src/lib/permission-evaluator.js';
import { checkAnyLegacyCompanyPermission, PERMISSIONS } from '../src/middleware/authorize.js';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const secondCompanyId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const permissionIds = new Map(
  Object.keys(PERMISSIONS).map((key, index) => [key, `permission-${index}`]),
);
const companyPermissions = new Set([
  'students:view',
  'students:edit',
  'sales:create',
  'sales:edit',
  'sales:void',
]);

function makeSource(overrides: Partial<PermissionDataSource> = {}) {
  const calls: Record<string, number> = {};
  const count = (operation: string) => { calls[operation] = (calls[operation] ?? 0) + 1; };
  const users = new Map<string, { id: string; isActive: boolean; roleId: number; role: { name: string } }>();
  const assignments = new Map<string, string>();
  const defaults = new Map<string, string>();
  const definitions = new Map(
    Object.keys(PERMISSIONS).map((key, index) => [key, {
      id: `permission-${index}`,
      key,
      scope: companyPermissions.has(key) ? 'company' : 'global',
      isProtected: key === 'users:manage',
      isActive: true,
    }]),
  );
  const memberships = new Set<string>();
  const companyOverrides = new Map<string, string>();
  const companies = new Map([[companyId, { isActive: true }]]);
  let userAssignmentReads = 0;

  const source: PermissionDataSource = {
    async findUser(id) { count('findUser'); return users.get(id) ?? null; },
    async findPermission(key) { count('findPermission'); return definitions.get(key) ?? null; },
    async findUserAssignment(id, permissionId) {
      count('findUserAssignment');
      userAssignmentReads += 1;
      return assignments.get(`${id}:${permissionId}`) ?? null;
    },
    async findRoleDefault(roleId, permissionId) {
      count('findRoleDefault');
      return defaults.get(`${roleId}:${permissionId}`) ?? null;
    },
    async findCompany(id) { count('findCompany'); return companies.get(id) ?? null; },
    async findActiveCompanyIds(id) {
      count('findActiveCompanyIds');
      return [...memberships]
        .filter((key) => key.startsWith(`${id}:`))
        .map((key) => key.slice(id.length + 1))
        .filter((targetCompanyId) => companies.get(targetCompanyId)?.isActive);
    },
    async findCompanyMembership(id, targetCompanyId, permission) {
      count('findCompanyMembership');
      const key = `${id}:${targetCompanyId}`;
      if (!memberships.has(key)) return null;
      return { effect: companyOverrides.get(`${key}:${permission}`) ?? null };
    },
    ...overrides,
  };

  function addUser(id: string, role: string, isActive = true) {
    const roleId = ['superadmin', 'admin', 'user', 'viewer'].indexOf(role) + 1;
    users.set(id, { id, isActive, roleId, role: { name: role } });
    return roleId;
  }

  function grantRole(roleId: number, permission: string) {
    setRoleEffect(roleId, permission, 'allow');
  }

  function setRoleEffect(roleId: number, permission: string, effect: string) {
    defaults.set(`${roleId}:${permissionIds.get(permission)}`, effect);
  }

  function setUserEffect(id: string, permission: string, effect: string) {
    assignments.set(`${id}:${permissionIds.get(permission)}`, effect);
  }

  function addMembership(
    id: string,
    effects: Record<string, string | null> = {},
    targetCompanyId = companyId,
  ) {
    const key = `${id}:${targetCompanyId}`;
    memberships.add(key);
    for (const [permission, effect] of Object.entries(effects)) {
      if (effect === null) companyOverrides.delete(`${key}:${permission}`);
      else companyOverrides.set(`${key}:${permission}`, effect);
    }
  }

  function addCompany(id: string, isActive = true) {
    companies.set(id, { isActive });
  }

  return {
    source,
    calls,
    definitions,
    companies,
    addUser,
    addMembership,
    grantRole,
    setRoleEffect,
    setUserEffect,
    addCompany,
    getUserAssignmentReads: () => userAssignmentReads,
  };
}

test('global role decisions match the role map except Viewer is capped to no global grants', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roles = ['superadmin', 'admin', 'user', 'viewer'];

  for (const role of roles) {
    const userId = `user-${role}`;
    const roleId = fixture.addUser(userId, role);
    for (const [permission, allowedRoles] of Object.entries(PERMISSIONS)) {
      if (companyPermissions.has(permission) || permission === 'users:manage') continue;
      if (allowedRoles.includes(role)) fixture.grantRole(roleId, permission);
      const actual = await evaluator.evaluateGlobal(userId, permission);
      assert.equal(actual.allowed, role === 'viewer' ? false : allowedRoles.includes(role), `${role} ${permission}`);
    }
  }
});

test('items:view is granted to all default roles while items:edit stays limited to admins', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);

  for (const role of ['superadmin', 'admin', 'user', 'viewer']) {
    const userId = `items-${role}`;
    const roleId = fixture.addUser(userId, role);
    if (PERMISSIONS['items:view'].includes(role)) fixture.grantRole(roleId, 'items:view');
    if (PERMISSIONS['items:edit'].includes(role)) fixture.grantRole(roleId, 'items:edit');

    assert.equal((await evaluator.evaluateGlobal(userId, 'items:view')).allowed, role !== 'viewer', role);
    assert.equal(
      (await evaluator.evaluateGlobal(userId, 'items:edit')).allowed,
      role !== 'viewer' && PERMISSIONS['items:edit'].includes(role),
      role,
    );
  }

  const deniedRole = fixture.addUser('items-explicit-deny', 'user');
  fixture.grantRole(deniedRole, 'items:view');
  fixture.setUserEffect('items-explicit-deny', 'items:view', 'deny');
  assert.equal((await evaluator.evaluateGlobal('items-explicit-deny', 'items:view')).allowed, false);
});

test('Viewer ceiling overrides custom global and company grants while preserving company-scoped student view', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('viewer-custom', 'viewer');
  fixture.grantRole(roleId, 'items:view');
  fixture.grantRole(roleId, 'sales:create');
  fixture.setUserEffect('viewer-custom', 'items:view', 'allow');
  fixture.addMembership('viewer-custom', {
    'students:view': 'grant',
    'students:edit': 'grant',
    'sales:create': 'grant',
    'sales:edit': 'grant',
    'sales:void': 'grant',
  });

  assert.equal((await evaluator.evaluateGlobal('viewer-custom', 'items:view')).allowed, false);
  assert.equal((await evaluator.evaluateCompany('viewer-custom', 'students:view', companyId)).allowed, true);
  for (const permission of ['students:edit', 'sales:create', 'sales:edit', 'sales:void']) {
    assert.equal((await evaluator.evaluateCompany('viewer-custom', permission, companyId)).allowed, false, permission);
  }
});

test('company defaults match the static role map for all roles when membership exists', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roles = ['superadmin', 'admin', 'user', 'viewer'];

  for (const role of roles) {
    const userId = `company-${role}`;
    const roleId = fixture.addUser(userId, role);
    fixture.addMembership(userId);
    for (const permission of companyPermissions) {
      const expected = PERMISSIONS[permission].includes(role);
      if (expected && role !== 'superadmin') fixture.grantRole(roleId, permission);
      const result = await evaluator.evaluateCompany(userId, permission, companyId);
      assert.equal(result.allowed, expected, `${role} ${permission}`);
    }
  }
});

test('an active assigned sales user can create in that company but not an unassigned company', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('sales-user', 'user');
  fixture.grantRole(roleId, 'items:view');
  fixture.grantRole(roleId, 'students:view');
  fixture.grantRole(roleId, 'sales:create');
  fixture.addMembership('sales-user', {}, companyId);
  fixture.addCompany(secondCompanyId);

  assert.equal((await evaluator.evaluateGlobal('sales-user', 'items:view')).allowed, true);
  assert.equal((await evaluator.evaluateCompany('sales-user', 'students:view', companyId)).allowed, true);
  assert.equal((await evaluator.evaluateCompany('sales-user', 'sales:create', companyId)).allowed, true);
  assert.equal((await evaluator.evaluateCompany('sales-user', 'sales:create', secondCompanyId)).allowed, false);

  fixture.addMembership('sales-user', { 'sales:create': 'deny' }, companyId);
  assert.deepEqual(await evaluator.evaluateCompany('sales-user', 'sales:create', companyId), {
    allowed: false,
    reason: 'company-deny',
  });
});

test('protected users:manage is system-policy-only for Superadmin', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('root', 'superadmin');
  const adminRoleId = fixture.addUser('admin', 'admin');
  fixture.grantRole(adminRoleId, 'users:manage');
  fixture.setUserEffect('admin', 'users:manage', 'allow');

  assert.deepEqual(await evaluator.evaluateGlobal('root', 'users:manage'), {
    allowed: true,
    reason: 'protected-permission',
  });
  assert.deepEqual(await evaluator.evaluateGlobal('admin', 'users:manage'), {
    allowed: false,
    reason: 'protected-permission',
  });
});

test('updating a user assignment from allow to deny overrides user allow and role default', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('user-1', 'user');
  fixture.grantRole(roleId, 'reports:view');
  fixture.setUserEffect('user-1', 'reports:view', 'allow');
  fixture.setUserEffect('user-1', 'reports:view', 'deny');

  assert.deepEqual(await evaluator.evaluateGlobal('user-1', 'reports:view'), {
    allowed: false,
    reason: 'user-deny',
  });
});

test('global user allow overrides a role-default deny', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('user-allow', 'user');
  fixture.setRoleEffect(roleId, 'reports:view', 'deny');
  fixture.setUserEffect('user-allow', 'reports:view', 'allow');

  assert.deepEqual(await evaluator.evaluateGlobal('user-allow', 'reports:view'), {
    allowed: true,
    reason: 'user-allow',
  });
});

test('company deny and grant override role defaults using existing grant/deny values', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('denied', 'user');
  fixture.grantRole(roleId, 'students:view');
  fixture.addMembership('denied', { 'students:view': 'deny' });
  assert.deepEqual(await evaluator.evaluateCompany('denied', 'students:view', companyId), {
    allowed: false,
    reason: 'company-deny',
  });

  fixture.addUser('granted', 'viewer');
  fixture.addMembership('granted', { 'students:view': 'grant' });
  assert.deepEqual(await evaluator.evaluateCompany('granted', 'students:view', companyId), {
    allowed: true,
    reason: 'company-allow',
  });
});

test('company grant overrides a role-default deny', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('company-grant', 'viewer');
  fixture.setRoleEffect(roleId, 'students:view', 'deny');
  fixture.addMembership('company-grant', { 'students:view': 'grant' });

  assert.deepEqual(await evaluator.evaluateCompany('company-grant', 'students:view', companyId), {
    allowed: true,
    reason: 'company-allow',
  });
});

test('sales:edit allows its configured roles, denies viewers, and honors company deny overrides', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);

  for (const role of ['superadmin', 'admin', 'user', 'viewer']) {
    const userId = `sales-edit-${role}`;
    const roleId = fixture.addUser(userId, role);
    fixture.addMembership(userId);
    if (role !== 'superadmin' && role !== 'viewer') {
      fixture.grantRole(roleId, 'sales:edit');
    }

    const result = await evaluator.evaluateCompany(userId, 'sales:edit', companyId);
    assert.equal(result.allowed, role !== 'viewer', role);
  }

  const adminRoleId = fixture.addUser('sales-edit-denied-admin', 'admin');
  fixture.grantRole(adminRoleId, 'sales:edit');
  fixture.addMembership('sales-edit-denied-admin', { 'sales:edit': 'deny' });
  assert.deepEqual(
    await evaluator.evaluateCompany('sales-edit-denied-admin', 'sales:edit', companyId),
    { allowed: false, reason: 'company-deny' },
  );
});

test('viewer without an explicit sales:create grant remains denied', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const viewerRoleId = fixture.addUser('sales-create-viewer', 'viewer');
  fixture.addMembership('sales-create-viewer');
  assert.equal(viewerRoleId > 0, true);
  assert.deepEqual(
    await evaluator.evaluateCompany('sales-create-viewer', 'sales:create', companyId),
    { allowed: false, reason: 'default-deny' },
  );
});

test('company evaluation requires membership and never reads global assignments', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('staff', 'user');
  fixture.grantRole(roleId, 'students:view');
  fixture.setUserEffect('staff', 'students:view', 'allow');

  assert.deepEqual(await evaluator.evaluateCompany('staff', 'students:view', companyId), {
    allowed: false,
    reason: 'missing-company-membership',
  });
  assert.equal(fixture.getUserAssignmentReads(), 0);

  fixture.addMembership('staff');
  assert.deepEqual(await evaluator.evaluateCompany('staff', 'students:view', companyId), {
    allowed: true,
    reason: 'role-default',
  });
  assert.equal(fixture.getUserAssignmentReads(), 0);
});

test('any-company evaluation requires an active membership with effective permission', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  const roleId = fixture.addUser('denied', 'user');
  fixture.grantRole(roleId, 'students:view');

  assert.equal((await evaluator.evaluateAnyCompany('denied', 'students:view')).reason, 'missing-company-membership');

  fixture.addMembership('denied', { 'students:view': 'deny' });
  assert.equal((await evaluator.evaluateAnyCompany('denied', 'students:view')).reason, 'company-deny');

  fixture.addUser('granted', 'user');
  fixture.addMembership('granted', { 'students:view': 'grant' });
  assert.deepEqual(await evaluator.evaluateAnyCompany('granted', 'students:view'), {
    allowed: true,
    reason: 'company-allow',
  });
});

test('any-company evaluation reuses identity and permission lookups for every membership', async () => {
  for (const companyCount of [1, 5, 10]) {
    const fixture = makeSource();
    const evaluator = createPermissionEvaluator(fixture.source);
    const roleId = fixture.addUser(`reuse-${companyCount}`, 'admin');
    fixture.grantRole(roleId, 'students:view');
    const companyIds = Array.from({ length: companyCount }, (_, index) =>
      `${String(index + 1).padStart(8, '0')}-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    );
    for (const id of companyIds) {
      fixture.addCompany(id);
      fixture.addMembership(`reuse-${companyCount}`, {}, id);
    }

    assert.deepEqual(await evaluator.evaluateAnyCompany(`reuse-${companyCount}`, 'students:view'), {
      allowed: true,
      reason: 'role-default',
    });
    assert.deepEqual(fixture.calls, {
      findUser: 1,
      findPermission: 1,
      findActiveCompanyIds: 1,
      findCompany: companyCount,
      findCompanyMembership: companyCount,
      findRoleDefault: companyCount,
    });
  }
});

test('aggregate company access allows when one membership denies and another grants', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('multi-company', 'user');
  fixture.addCompany(secondCompanyId);
  fixture.addMembership('multi-company', { 'students:view': 'deny' }, companyId);
  fixture.addMembership('multi-company', { 'students:view': 'grant' }, secondCompanyId);

  assert.deepEqual(await evaluator.evaluateAnyCompany('multi-company', 'students:view'), {
    allowed: true,
    reason: 'company-allow',
  });
});

test('aggregate company access denies when every membership denies or defaults to deny', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('multi-denied', 'viewer');
  fixture.addCompany(secondCompanyId);
  fixture.addMembership('multi-denied', { 'students:view': 'deny' }, companyId);
  fixture.addMembership('multi-denied', {}, secondCompanyId);

  assert.deepEqual(await evaluator.evaluateAnyCompany('multi-denied', 'students:view'), {
    allowed: false,
    reason: 'company-deny',
  });
});

test('users with no active company memberships are denied aggregate access', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('no-memberships', 'user');

  assert.deepEqual(await evaluator.evaluateAnyCompany('no-memberships', 'students:view'), {
    allowed: false,
    reason: 'missing-company-membership',
  });
});

test('any-company evaluation rejects disabled users and unknown permissions before membership lookup', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('disabled-any-company', 'admin', false);
  fixture.addUser('active-any-company', 'admin');

  assert.deepEqual(await evaluator.evaluateAnyCompany('disabled-any-company', 'students:view'), {
    allowed: false,
    reason: 'inactive-user',
  });
  assert.deepEqual(await evaluator.evaluateAnyCompany('active-any-company', 'unknown:permission'), {
    allowed: false,
    reason: 'unknown-permission',
  });
  assert.deepEqual(fixture.calls, {
    findUser: 2,
    findPermission: 1,
  });
});

test('inactive companies do not contribute to aggregate access', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('inactive-membership', 'user');
  fixture.addCompany(secondCompanyId, false);
  fixture.addMembership('inactive-membership', { 'students:view': 'grant' }, secondCompanyId);

  assert.deepEqual(await evaluator.evaluateAnyCompany('inactive-membership', 'students:view'), {
    allowed: false,
    reason: 'missing-company-membership',
  });
});

test('Superadmin aggregate access is allowed even with zero active company memberships', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('root-no-membership', 'superadmin');

  assert.deepEqual(await evaluator.evaluateAnyCompany('root-no-membership', 'students:view'), {
    allowed: true,
    reason: 'superadmin-company-access',
  });
});

test('legacy shared stock and alerts policy requires an active company membership except for Superadmin', async () => {
  const lookup = async (_userId: string, _permission: string) => [];
  assert.equal(await checkAnyLegacyCompanyPermission('staff', 'user', 'students:view', lookup), false);
  assert.equal(await checkAnyLegacyCompanyPermission('root', 'superadmin', 'students:view', lookup), true);

  const mixedMemberships = async () => [{ effect: 'deny' }, { effect: 'grant' }];
  assert.equal(await checkAnyLegacyCompanyPermission('staff', 'user', 'students:view', mixedMemberships), true);

  const deniedMemberships = async () => [{ effect: 'deny' }, { effect: 'deny' }];
  assert.equal(await checkAnyLegacyCompanyPermission('staff', 'user', 'students:view', deniedMemberships), false);
});

test('global and company evaluators reject permissions of the wrong scope', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('user', 'user');

  assert.deepEqual(await evaluator.evaluateGlobal('user', 'students:view'), {
    allowed: false,
    reason: 'scope-mismatch',
  });
  assert.deepEqual(await evaluator.evaluateCompany('user', 'reports:view', companyId), {
    allowed: false,
    reason: 'scope-mismatch',
  });
});

test('unknown and inactive identities, permissions, and companies deny', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('inactive', 'user', false);
  fixture.addUser('active', 'user');
  fixture.definitions.set('disabled', {
    id: 'disabled-id', key: 'disabled', scope: 'global', isProtected: false, isActive: false,
  });
  fixture.companies.set(companyId, { isActive: false });

  assert.equal((await evaluator.evaluateGlobal(undefined, 'reports:view')).reason, 'unauthenticated');
  assert.equal((await evaluator.evaluateGlobal('inactive', 'reports:view')).reason, 'inactive-user');
  assert.equal((await evaluator.evaluateGlobal('active', 'not-known')).reason, 'unknown-permission');
  assert.equal((await evaluator.evaluateGlobal('active', 'disabled')).reason, 'inactive-permission');
  assert.equal((await evaluator.evaluateCompany('active', 'students:view', undefined)).reason, 'missing-company-id');
  assert.equal((await evaluator.evaluateCompany('active', 'students:view', 'not-a-uuid')).reason, 'invalid-company-id');
  assert.equal((await evaluator.evaluateCompany('active', 'students:view', companyId)).reason, 'inactive-company');
});

test('Superadmin retains all-company access but inactive companies remain denied', async () => {
  const fixture = makeSource();
  const evaluator = createPermissionEvaluator(fixture.source);
  fixture.addUser('root', 'superadmin');

  assert.deepEqual(await evaluator.evaluateCompany('root', 'students:view', companyId), {
    allowed: true,
    reason: 'superadmin-company-access',
  });
  fixture.companies.set(companyId, { isActive: false });
  assert.deepEqual(await evaluator.evaluateCompany('root', 'students:view', companyId), {
    allowed: false,
    reason: 'inactive-company',
  });
});
