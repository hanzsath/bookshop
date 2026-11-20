import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPermissionManagementService,
  PermissionManagementError,
  type ManagedPermission,
  type ManagedRole,
  type ManagedUser,
  type ManagedEffect,
  type PermissionAuditEvent,
  type PermissionManagementStore,
  type PermissionManagementTransaction,
} from '../src/lib/permission-management.js';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const companyKeys = new Set(['students:view', 'students:edit', 'sales:create', 'sales:edit', 'sales:void']);
const permissionKeys = [
  'users:manage', 'audit:view', 'sales:void', 'stock:adjust', 'sales:create',
  'items:view', 'items:edit', 'salaries:enter', 'reports:view', 'finance:view', 'exports:create',
  'students:view', 'students:edit', 'companies:edit', 'settings:edit',
  'other-invoices:view', 'other-invoices:create', 'other-invoices:void', 'other-invoices:settings',
];

function makeManagementFixture() {
  const roles: ManagedRole[] = [
    { id: 1, name: 'superadmin' },
    { id: 2, name: 'admin' },
    { id: 3, name: 'user' },
    { id: 4, name: 'viewer' },
  ];
  const permissions: ManagedPermission[] = permissionKeys.map((key, index) => ({
    id: `permission-${index}`,
    key,
    module: key.split(':')[0],
    action: key.split(':')[1],
    scope: companyKeys.has(key) ? 'company' : 'global',
    isProtected: key === 'users:manage',
    isActive: true,
  }));
  const users: ManagedUser[] = roles.map((role, index) => ({
    id: `user-${role.name}`,
    username: role.name,
    isActive: true,
    roleId: role.id,
    role: { name: role.name },
  }));
  users.push({
    id: 'target-user', username: 'target', isActive: true, roleId: 3, role: { name: 'user' },
  });
  users.push({
    id: 'other-admin', username: 'other-admin', isActive: true, roleId: 2, role: { name: 'admin' },
  });
  users.push({
    id: 'inactive-user', username: 'inactive', isActive: false, roleId: 3, role: { name: 'user' },
  });

  type State = {
    roleDefaults: Map<string, ManagedEffect>;
    assignments: Map<string, ManagedEffect>;
    companyOverrides: Map<string, string>;
    audit: PermissionAuditEvent[];
  };
  let state: State = {
    roleDefaults: new Map(),
    assignments: new Map(),
    companyOverrides: new Map(),
    audit: [],
  };
  let failAudit = false;

  const keyOf = (first: string | number, second: string) => `${first}:${second}`;
  const getUser = (id: string) => users.find((user) => user.id === id) ?? null;
  const getPermissionById = (id: string) => permissions.find((item) => item.id === id)!;
  const roleDefaultsFor = (current: State, roleId: number) => [...current.roleDefaults.entries()]
    .filter(([key]) => key.startsWith(`${roleId}:`))
    .map(([key, row]) => ({ permission: getPermissionById(key.split(':')[1]), effect: row.effect, updatedAt: row.updatedAt ?? new Date(0) }));
  const assignmentsFor = (current: State, userId: string) => [...current.assignments.entries()]
    .filter(([key]) => key.startsWith(`${userId}:`))
    .map(([key, row]) => ({ permission: getPermissionById(key.split(':')[1]), effect: row.effect, updatedAt: row.updatedAt ?? new Date(0) }));

  function transactionView(current: State): PermissionManagementTransaction {
    return {
      async findUser(id) { return getUser(id); },
      async findPermission(key) { return permissions.find((item) => item.key === key) ?? null; },
      async findRole(name) { return roles.find((role) => role.name === name) ?? null; },
      async findRoleDefault(roleId, permissionId) { return current.roleDefaults.get(keyOf(roleId, permissionId)) ?? null; },
      async findUserAssignment(userId, permissionId) { return current.assignments.get(keyOf(userId, permissionId)) ?? null; },
      async upsertRoleDefault(roleId, permissionId, effect) {
        current.roleDefaults.set(keyOf(roleId, permissionId), { effect, updatedAt: new Date() });
      },
      async deleteRoleDefault(roleId, permissionId) { current.roleDefaults.delete(keyOf(roleId, permissionId)); },
      async upsertUserAssignment(userId, permissionId, effect) {
        current.assignments.set(keyOf(userId, permissionId), { effect, updatedAt: new Date() });
      },
      async deleteUserAssignment(userId, permissionId) { current.assignments.delete(keyOf(userId, permissionId)); },
      async createAuditEvent(event) {
        if (failAudit) throw new Error('audit write failed');
        current.audit.push(event);
      },
    };
  }

  const store: PermissionManagementStore = {
    ...transactionView(state),
    async listDefinitions() { return permissions; },
    async listActiveUsers() {
      return users
        .filter((user) => user.isActive)
        .map((user) => ({
          id: user.id,
          username: user.username,
          displayName: user.username,
          isActive: user.isActive,
          role: user.role,
        }));
    },
    async listRoleDefaults(roleId) { return roleDefaultsFor(state, roleId); },
    async listUserAssignments(userId) { return assignmentsFor(state, userId); },
    async findCompany(id) { return id === companyId ? { id, isActive: true } : null; },
    async findCompanyMembership(userId, targetCompanyId, permission) {
      const effect = state.companyOverrides.get(`${userId}:${targetCompanyId}:${permission}`);
      return userId === 'target-user' && targetCompanyId === companyId
        ? { effect: effect ?? null }
        : null;
    },
    async transaction(operation) {
      const draft: State = {
        roleDefaults: new Map(state.roleDefaults),
        assignments: new Map(state.assignments),
        companyOverrides: new Map(state.companyOverrides),
        audit: [...state.audit],
      };
      const result = await operation(transactionView(draft));
      state = draft;
      return result;
    },
  };

  return {
    service: createPermissionManagementService(store),
    permissions,
    users,
    audit: () => state.audit,
    assignments: () => state.assignments,
    roleDefaults: () => state.roleDefaults,
    failNextAudit() { failAudit = true; },
    allowAudit() { failAudit = false; },
    addUser(user: ManagedUser) { users.push(user); },
    deactivatePermission(key: string) {
      const permission = permissions.find((item) => item.key === key)!;
      permission.isActive = false;
    },
  };
}

async function expectStatus(operation: Promise<unknown>, status: number) {
  await assert.rejects(operation, (error: unknown) =>
    error instanceof PermissionManagementError && error.status === status,
  );
}

test('Admin can list only active user and viewer accounts, excluding self', async () => {
  const fixture = makeManagementFixture();

  const users = await fixture.service.listManageableUsers('user-admin') as Array<{
    id: string;
    role: { name: string };
  }>;

  assert.deepEqual(
    users.map((user) => user.id),
    ['user-user', 'user-viewer', 'target-user'],
  );

  assert.ok(users.every((user) =>
    ['user', 'viewer'].includes(user.role.name),
  ));

  assert.ok(users.every((user) => user.id !== 'user-admin'));
  assert.ok(users.every((user) => user.id !== 'user-superadmin'));
  assert.ok(users.every((user) => user.id !== 'inactive-user'));
});

test('Superadmin can list all other active roles but not self or inactive accounts', async () => {
  const fixture = makeManagementFixture();

  const users = await fixture.service.listManageableUsers('user-superadmin') as Array<{
    id: string;
    role: { name: string };
  }>;

  assert.deepEqual(
    users.map((user) => user.id),
    ['user-admin', 'user-user', 'user-viewer', 'target-user', 'other-admin'],
  );

  assert.ok(users.every((user) => user.id !== 'user-superadmin'));
  assert.ok(users.every((user) => user.id !== 'inactive-user'));
});

test('all fixed system roles can be read but no custom role is accepted', async () => {
  const fixture = makeManagementFixture();
  for (const role of ['superadmin', 'admin', 'user', 'viewer']) {
    const result = await fixture.service.getRoleDefaults('user-superadmin', role);
    assert.equal(result.role, role);
  }
  await expectStatus(fixture.service.getRoleDefaults('user-superadmin', 'custom'), 404);
});

test('only Superadmin may change role defaults and protected users:manage is never grantable', async () => {
  const fixture = makeManagementFixture();
  await expectStatus(fixture.service.setRoleDefault('user-admin', 'user', 'reports:view', 'allow'), 403);
  await expectStatus(fixture.service.setRoleDefault('user-superadmin', 'user', 'users:manage', 'allow'), 403);
  await expectStatus(fixture.service.setRoleDefault('user-superadmin', 'user', 'users:manage', 'deny'), 403);

  const result = await fixture.service.setRoleDefault('user-superadmin', 'user', 'reports:view', 'deny');
  assert.deepEqual(result, { changed: true, effect: 'deny' });
  assert.equal(fixture.audit().at(-1)?.action, 'permissions.role_default.updated');
  assert.equal(fixture.audit().at(-1)?.userId, 'user-superadmin');
  assert.equal(fixture.audit().at(-1)?.details.previousEffect, null);
  assert.equal(fixture.audit().at(-1)?.details.newEffect, 'deny');
  assert.equal(typeof fixture.audit().at(-1)?.details.changedAt, 'string');
});

test('role default deletion restores deny-by-default and audits previous/new effect', async () => {
  const fixture = makeManagementFixture();
  await fixture.service.setRoleDefault('user-superadmin', 'viewer', 'reports:view', 'allow');
  const result = await fixture.service.removeRoleDefault('user-superadmin', 'viewer', 'reports:view');
  assert.deepEqual(result, { changed: true });
  assert.equal(fixture.roleDefaults().size, 0);
  assert.equal(fixture.audit().at(-1)?.details.previousEffect, 'allow');
  assert.equal(fixture.audit().at(-1)?.details.newEffect, null);
});

test('Admin can manage only active user/viewer targets and cannot modify self, Admin, or Superadmin', async () => {
  const fixture = makeManagementFixture();
  await expectStatus(fixture.service.setUserAssignment('user-admin', 'user-admin', 'reports:view', 'allow'), 403);
  await expectStatus(fixture.service.setUserAssignment('user-admin', 'other-admin', 'reports:view', 'allow'), 403);
  await expectStatus(fixture.service.setUserAssignment('user-admin', 'user-superadmin', 'reports:view', 'allow'), 403);
  await expectStatus(fixture.service.setUserAssignment('user-admin', 'inactive-user', 'reports:view', 'allow'), 404);
  const result = await fixture.service.setUserAssignment('user-admin', 'target-user', 'reports:view', 'allow');
  assert.deepEqual(result, { changed: true, effect: 'allow' });
});

test('user assignments reject unknown, inactive, company-scoped, protected keys and invalid effects', async () => {
  const fixture = makeManagementFixture();
  await expectStatus(fixture.service.setUserAssignment('user-superadmin', 'target-user', 'not:a-permission', 'allow'), 404);
  fixture.deactivatePermission('audit:view');
  await expectStatus(fixture.service.setUserAssignment('user-superadmin', 'target-user', 'audit:view', 'allow'), 404);
  await expectStatus(fixture.service.setUserAssignment('user-superadmin', 'target-user', 'students:view', 'allow'), 400);
  await expectStatus(fixture.service.setUserAssignment('user-superadmin', 'target-user', 'users:manage', 'allow'), 403);
  await expectStatus(fixture.service.setUserAssignment('user-superadmin', 'target-user', 'reports:view', 'inherit'), 400);
});

test('user assignment create/update/delete restores inheritance and audits each change', async () => {
  const fixture = makeManagementFixture();
  await fixture.service.setUserAssignment('user-admin', 'target-user', 'reports:view', 'deny');
  await fixture.service.setUserAssignment('user-admin', 'target-user', 'reports:view', 'allow');
  assert.equal(fixture.assignments().size, 1);
  assert.equal(fixture.assignments().values().next().value?.effect, 'allow');
  await fixture.service.removeUserAssignment('user-admin', 'target-user', 'reports:view');
  assert.equal(fixture.assignments().size, 0);
  assert.equal(fixture.audit().length, 3);
  assert.equal(fixture.audit().at(-1)?.details.previousEffect, 'allow');
  assert.equal(fixture.audit().at(-1)?.details.newEffect, null);
  assert.equal(fixture.audit().at(-1)?.details.affectedUserId, 'target-user');
});

test('assignment and audit write roll back together when audit fails', async () => {
  const fixture = makeManagementFixture();
  fixture.failNextAudit();
  await assert.rejects(fixture.service.setUserAssignment('user-superadmin', 'target-user', 'reports:view', 'allow'));
  assert.equal(fixture.assignments().size, 0);
  fixture.allowAudit();
  await fixture.service.setUserAssignment('user-superadmin', 'target-user', 'reports:view', 'allow');
  assert.equal(fixture.assignments().size, 1);
});

test('effective permissions combine global overrides/defaults and company context', async () => {
  const fixture = makeManagementFixture();
  await fixture.service.setRoleDefault('user-superadmin', 'user', 'reports:view', 'deny');
  await fixture.service.setUserAssignment('user-superadmin', 'target-user', 'reports:view', 'allow');
  const withoutCompany = await fixture.service.getEffectivePermissions('user-admin', 'target-user') as any;
  assert.equal(withoutCompany.permissions.find((p: any) => p.key === 'reports:view').allowed, true);
  assert.equal(withoutCompany.permissions.find((p: any) => p.key === 'students:view').reason, 'missing-company-id');

  const withCompany = await fixture.service.getEffectivePermissions('user-admin', 'target-user', companyId) as any;
  assert.equal(withCompany.permissions.find((p: any) => p.key === 'students:view').allowed, false);
});

test('user and permission reads require an active manager and only fixed roles are recognized', async () => {
  const fixture = makeManagementFixture();
  await expectStatus(fixture.service.listDefinitions('inactive-user'), 401);
  const definitions = await fixture.service.listDefinitions('user-admin') as ManagedPermission[];
  assert.equal(definitions.length, 19);
  assert.equal(definitions.some((permission) => permission.key === 'roles:defaults'), false);
});
