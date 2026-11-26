import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { withMaintenanceProtectedTransaction } from '../modules/maintenance/maintenance-transactions.js';

export const SYSTEM_PROTECTED_PERMISSION_KEYS = new Set(['users:manage']);
export const SYSTEM_ROLES = ['superadmin', 'admin', 'user', 'viewer'] as const;
export type SystemRole = (typeof SYSTEM_ROLES)[number];
export type GlobalPermissionEffect = 'allow' | 'deny';

export interface ManagedUser {
  id: string;
  isActive: boolean;
  roleId: number;
  username: string;
  role: { name: string };
}

export interface ManageableUser {
  id: string;
  username: string;
  displayName: string;
  isActive: boolean;
  role: { name: string };
}

export interface ManagedPermission {
  id: string;
  key: string;
  module: string;
  action: string;
  scope: string;
  isProtected: boolean;
  isActive: boolean;
}

export interface ManagedRole {
  id: number;
  name: string;
}

export interface ManagedEffect {
  effect: string;
  updatedAt?: Date;
}

export interface PermissionAuditEvent {
  userId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface PermissionManagementTransaction {
  findUser(userId: string): Promise<ManagedUser | null>;
  findPermission(key: string): Promise<ManagedPermission | null>;
  findRole(name: string): Promise<ManagedRole | null>;
  findRoleDefault(roleId: number, permissionId: string): Promise<ManagedEffect | null>;
  findUserAssignment(userId: string, permissionId: string): Promise<ManagedEffect | null>;
  upsertRoleDefault(roleId: number, permissionId: string, effect: GlobalPermissionEffect): Promise<void>;
  deleteRoleDefault(roleId: number, permissionId: string): Promise<void>;
  upsertUserAssignment(userId: string, permissionId: string, effect: GlobalPermissionEffect): Promise<void>;
  deleteUserAssignment(userId: string, permissionId: string): Promise<void>;
  createAuditEvent(event: PermissionAuditEvent): Promise<void>;
}

export interface PermissionManagementStore extends PermissionManagementTransaction {
  listDefinitions(): Promise<ManagedPermission[]>;
  listActiveUsers(): Promise<ManageableUser[]>;
  listRoleDefaults(roleId: number): Promise<Array<{ permission: ManagedPermission; effect: string; updatedAt: Date }>>;
  listUserAssignments(userId: string): Promise<Array<{ permission: ManagedPermission; effect: string; updatedAt: Date }>>;
  findCompany(companyId: string): Promise<{ id: string; isActive: boolean } | null>;
  findCompanyMembership(userId: string, companyId: string, permission: string): Promise<{ effect: string | null } | null>;
  transaction<T>(operation: (tx: PermissionManagementTransaction) => Promise<T>): Promise<T>;
}

export class PermissionManagementError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'PermissionManagementError';
  }
}

const prismaStore: PermissionManagementStore = {
  async findUser(userId) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isActive: true,
        roleId: true,
        username: true,
        role: { select: { name: true } },
      },
    });
  },
  async listActiveUsers() {
    return prisma.user.findMany({
      where: { isActive: true },
      orderBy: { displayName: 'asc' },
      select: {
        id: true,
        username: true,
        displayName: true,
        isActive: true,
        role: { select: { name: true } },
      },
    });
  },
  async findPermission(key) {
    return prisma.permissionDefinition.findUnique({
      where: { key },
      select: {
        id: true,
        key: true,
        module: true,
        action: true,
        scope: true,
        isProtected: true,
        isActive: true,
      },
    });
  },
  async findRole(name) {
    return prisma.role.findUnique({ where: { name }, select: { id: true, name: true } });
  },
  async findRoleDefault(roleId, permissionId) {
    return prisma.rolePermissionDefault.findUnique({
      where: { roleId_permissionId: { roleId, permissionId } },
      select: { effect: true, updatedAt: true },
    });
  },
  async findUserAssignment(userId, permissionId) {
    return prisma.userPermissionAssignment.findUnique({
      where: { userId_permissionId: { userId, permissionId } },
      select: { effect: true, updatedAt: true },
    });
  },
  async upsertRoleDefault(roleId, permissionId, effect) {
    await prisma.rolePermissionDefault.upsert({
      where: { roleId_permissionId: { roleId, permissionId } },
      create: { roleId, permissionId, effect },
      update: { effect },
    });
  },
  async deleteRoleDefault(roleId, permissionId) {
    await prisma.rolePermissionDefault.deleteMany({ where: { roleId, permissionId } });
  },
  async upsertUserAssignment(userId, permissionId, effect) {
    await prisma.userPermissionAssignment.upsert({
      where: { userId_permissionId: { userId, permissionId } },
      create: { userId, permissionId, effect },
      update: { effect },
    });
  },
  async deleteUserAssignment(userId, permissionId) {
    await prisma.userPermissionAssignment.deleteMany({ where: { userId, permissionId } });
  },
  async createAuditEvent(event) {
    await prisma.auditLog.create({ data: { ...event, details: event.details as Prisma.InputJsonObject } });
  },
  async listDefinitions() {
    return prisma.permissionDefinition.findMany({
      orderBy: [{ module: 'asc' }, { key: 'asc' }],
      select: {
        id: true,
        key: true,
        module: true,
        action: true,
        scope: true,
        isProtected: true,
        isActive: true,
      },
    });
  },
  async listRoleDefaults(roleId) {
    return prisma.rolePermissionDefault.findMany({
      where: { roleId },
      orderBy: { permission: { key: 'asc' } },
      select: {
        effect: true,
        updatedAt: true,
        permission: {
          select: {
            id: true,
            key: true,
            module: true,
            action: true,
            scope: true,
            isProtected: true,
            isActive: true,
          },
        },
      },
    });
  },
  async listUserAssignments(userId) {
    return prisma.userPermissionAssignment.findMany({
      where: { userId },
      orderBy: { permission: { key: 'asc' } },
      select: {
        effect: true,
        updatedAt: true,
        permission: {
          select: {
            id: true,
            key: true,
            module: true,
            action: true,
            scope: true,
            isProtected: true,
            isActive: true,
          },
        },
      },
    });
  },
  async findCompany(companyId) {
    return prisma.company.findUnique({ where: { id: companyId }, select: { id: true, isActive: true } });
  },
  async findCompanyMembership(userId, companyId, permission) {
    const membership = await prisma.userCompany.findUnique({
      where: { userId_companyId: { userId, companyId } },
      include: {
        permissions: { where: { permission }, select: { effect: true }, take: 1 },
      },
    });
    if (!membership) return null;
    return { effect: membership.permissions[0]?.effect ?? null };
  },
  async transaction(operation) {
    return withMaintenanceProtectedTransaction((tx) => operation(prismaTransactionAdapter(tx)));
  },
};

function prismaTransactionAdapter(client: any): PermissionManagementTransaction {
  return {
    async findUser(userId) {
      return client.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          isActive: true,
          roleId: true,
          username: true,
          role: { select: { name: true } },
        },
      });
    },
    async findPermission(key) {
      return client.permissionDefinition.findUnique({
        where: { key },
        select: { id: true, key: true, module: true, action: true, scope: true, isProtected: true, isActive: true },
      });
    },
    async findRole(name) {
      return client.role.findUnique({ where: { name }, select: { id: true, name: true } });
    },
    async findRoleDefault(roleId, permissionId) {
      return client.rolePermissionDefault.findUnique({
        where: { roleId_permissionId: { roleId, permissionId } },
        select: { effect: true, updatedAt: true },
      });
    },
    async findUserAssignment(userId, permissionId) {
      return client.userPermissionAssignment.findUnique({
        where: { userId_permissionId: { userId, permissionId } },
        select: { effect: true, updatedAt: true },
      });
    },
    async upsertRoleDefault(roleId, permissionId, effect) {
      await client.rolePermissionDefault.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        create: { roleId, permissionId, effect },
        update: { effect },
      });
    },
    async deleteRoleDefault(roleId, permissionId) {
      await client.rolePermissionDefault.deleteMany({ where: { roleId, permissionId } });
    },
    async upsertUserAssignment(userId, permissionId, effect) {
      await client.userPermissionAssignment.upsert({
        where: { userId_permissionId: { userId, permissionId } },
        create: { userId, permissionId, effect },
        update: { effect },
      });
    },
    async deleteUserAssignment(userId, permissionId) {
      await client.userPermissionAssignment.deleteMany({ where: { userId, permissionId } });
    },
    async createAuditEvent(event) {
      await client.auditLog.create({ data: { ...event, details: event.details as Prisma.InputJsonObject } });
    },
  };
}

function requireEffect(effect: string): asserts effect is GlobalPermissionEffect {
  if (effect !== 'allow' && effect !== 'deny') {
    throw new PermissionManagementError('Effect must be allow or deny', 400);
  }
}

function isProtected(permission: ManagedPermission) {
  return SYSTEM_PROTECTED_PERMISSION_KEYS.has(permission.key) || permission.isProtected;
}

function auditEvent(
  actorId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown>,
): PermissionAuditEvent {
  return { userId: actorId, action, entityType, entityId, details, createdAt: new Date() };
}

export function createPermissionManagementService(store: PermissionManagementStore) {
  async function requireManager(actorId: string, superadminOnly = false): Promise<ManagedUser> {
    const actor = await store.findUser(actorId);
    if (!actor?.isActive) throw new PermissionManagementError('Not authenticated', 401);
    if (superadminOnly ? actor.role.name !== 'superadmin' : !['superadmin', 'admin'].includes(actor.role.name)) {
      throw new PermissionManagementError('Forbidden', 403);
    }
    return actor;
  }

  async function requireTarget(
    actor: ManagedUser,
    targetId: string,
    tx?: PermissionManagementTransaction,
    forMutation = false,
  ) {
    const target = await (tx ?? store).findUser(targetId);
    if (!target?.isActive) throw new PermissionManagementError('Active user not found', 404);
    if (forMutation && actor.id === target.id) {
      throw new PermissionManagementError('You cannot modify your own permissions', 403);
    }
    if (actor.role.name === 'admin' && !['user', 'viewer'].includes(target.role.name)) {
      throw new PermissionManagementError('Admins may only manage user and viewer accounts', 403);
    }
    return target;
  }

  async function requirePermission(key: string, options: { globalOnly?: boolean; rejectProtected?: boolean } = {}, tx?: PermissionManagementTransaction) {
    const permission = await (tx ?? store).findPermission(key);
    if (!permission || !permission.isActive) {
      throw new PermissionManagementError('Active permission definition not found', 404);
    }
    if (options.globalOnly && permission.scope !== 'global') {
      throw new PermissionManagementError('User assignments are global-only', 400);
    }
    if (options.rejectProtected && isProtected(permission)) {
      throw new PermissionManagementError('Protected permissions cannot be assigned or changed here', 403);
    }
    return permission;
  }

  return {
    async listManageableUsers(actorId: string) {
      const actor = await requireManager(actorId);
      const users = await store.listActiveUsers();

      return users
        .filter((user) => user.isActive && user.id !== actor.id)
        .filter((user) =>
          actor.role.name === 'superadmin'
            ? true
            : ['user', 'viewer'].includes(user.role.name),
        )
        .map(({ id, username, displayName, role }) => ({
          id,
          username,
          displayName,
          role,
        }));
    },

    async listDefinitions(actorId: string) {
      await requireManager(actorId);
      return store.listDefinitions();
    },

    async getRoleDefaults(actorId: string, roleName: string) {
      await requireManager(actorId);
      const role = await store.findRole(roleName);
      if (!role || !SYSTEM_ROLES.includes(role.name as SystemRole)) {
        throw new PermissionManagementError('Unknown system role', 404);
      }
      const [definitions, defaults] = await Promise.all([
        store.listDefinitions(),
        store.listRoleDefaults(role.id),
      ]);
      const effects = new Map(defaults.map((entry) => [entry.permission.id, entry]));
      return {
        role: role.name,
        permissions: definitions.map((permission) => ({
          ...permission,
          effect: effects.get(permission.id)?.effect ?? null,
          updatedAt: effects.get(permission.id)?.updatedAt ?? null,
        })),
      };
    },

    async setRoleDefault(actorId: string, roleName: string, permissionKey: string, effect: string) {
      await requireManager(actorId, true);
      requireEffect(effect);
      return store.transaction(async (tx) => {
        const actor = await tx.findUser(actorId);
        if (!actor?.isActive || actor.role.name !== 'superadmin') {
          throw new PermissionManagementError('Forbidden', actor?.isActive ? 403 : 401);
        }
        const role = await tx.findRole(roleName);
        if (!role || !SYSTEM_ROLES.includes(role.name as SystemRole)) {
          throw new PermissionManagementError('Unknown system role', 404);
        }
        const permission = await requirePermission(permissionKey, { rejectProtected: true }, tx);
        const previous = await tx.findRoleDefault(role.id, permission.id);
        await tx.upsertRoleDefault(role.id, permission.id, effect);
        const changedAt = new Date();
        await tx.createAuditEvent(auditEvent(actorId, 'permissions.role_default.updated', 'permission_definition', permission.id, {
          roleName: role.name,
          permission: permission.key,
          previousEffect: previous?.effect ?? null,
          newEffect: effect,
          changedAt: changedAt.toISOString(),
        }));
        return { changed: previous?.effect !== effect, effect };
      });
    },

    async removeRoleDefault(actorId: string, roleName: string, permissionKey: string) {
      await requireManager(actorId, true);
      return store.transaction(async (tx) => {
        const actor = await tx.findUser(actorId);
        if (!actor?.isActive || actor.role.name !== 'superadmin') {
          throw new PermissionManagementError('Forbidden', actor?.isActive ? 403 : 401);
        }
        const role = await tx.findRole(roleName);
        if (!role || !SYSTEM_ROLES.includes(role.name as SystemRole)) {
          throw new PermissionManagementError('Unknown system role', 404);
        }
        const permission = await requirePermission(permissionKey, { rejectProtected: true }, tx);
        const previous = await tx.findRoleDefault(role.id, permission.id);
        if (!previous) return { changed: false };
        await tx.deleteRoleDefault(role.id, permission.id);
        const changedAt = new Date();
        await tx.createAuditEvent(auditEvent(actorId, 'permissions.role_default.removed', 'permission_definition', permission.id, {
          roleName: role.name,
          permission: permission.key,
          previousEffect: previous.effect,
          newEffect: null,
          changedAt: changedAt.toISOString(),
        }));
        return { changed: true };
      });
    },

    async getUserAssignments(actorId: string, targetId: string) {
      const actor = await requireManager(actorId);
      await requireTarget(actor, targetId);
      return store.listUserAssignments(targetId);
    },

    async setUserAssignment(actorId: string, targetId: string, permissionKey: string, effect: string) {
      await requireManager(actorId);
      requireEffect(effect);
      return store.transaction(async (tx) => {
        const actor = await tx.findUser(actorId);
        if (!actor?.isActive || !['superadmin', 'admin'].includes(actor.role.name)) {
          throw new PermissionManagementError('Forbidden', actor?.isActive ? 403 : 401);
        }
        const target = await requireTarget(actor, targetId, tx, true);
        const permission = await requirePermission(permissionKey, { globalOnly: true, rejectProtected: true }, tx);
        const previous = await tx.findUserAssignment(target.id, permission.id);
        await tx.upsertUserAssignment(target.id, permission.id, effect);
        const changedAt = new Date();
        await tx.createAuditEvent(auditEvent(actorId, 'permissions.user_assignment.updated', 'user', target.id, {
          affectedUserId: target.id,
          targetUsername: target.username,
          permission: permission.key,
          previousEffect: previous?.effect ?? null,
          newEffect: effect,
          changedAt: changedAt.toISOString(),
        }));
        return { changed: previous?.effect !== effect, effect };
      });
    },

    async removeUserAssignment(actorId: string, targetId: string, permissionKey: string) {
      await requireManager(actorId);
      return store.transaction(async (tx) => {
        const actor = await tx.findUser(actorId);
        if (!actor?.isActive || !['superadmin', 'admin'].includes(actor.role.name)) {
          throw new PermissionManagementError('Forbidden', actor?.isActive ? 403 : 401);
        }
        const target = await requireTarget(actor, targetId, tx, true);
        const permission = await requirePermission(permissionKey, { globalOnly: true, rejectProtected: true }, tx);
        const previous = await tx.findUserAssignment(target.id, permission.id);
        if (!previous) return { changed: false };
        await tx.deleteUserAssignment(target.id, permission.id);
        const changedAt = new Date();
        await tx.createAuditEvent(auditEvent(actorId, 'permissions.user_assignment.removed', 'user', target.id, {
          affectedUserId: target.id,
          targetUsername: target.username,
          permission: permission.key,
          previousEffect: previous.effect,
          newEffect: null,
          changedAt: changedAt.toISOString(),
        }));
        return { changed: true };
      });
    },

    async getEffectivePermissions(actorId: string, targetId: string, companyId?: string) {
      const actor = await requireManager(actorId);
      const target = await requireTarget(actor, targetId);
      let company: { id: string; isActive: boolean } | null = null;
      if (companyId) {
        company = await store.findCompany(companyId);
        if (!company?.isActive) throw new PermissionManagementError('Active company not found', 404);
      }
      const [definitions, assignments, roleDefaults] = await Promise.all([
        store.listDefinitions(),
        store.listUserAssignments(target.id),
        store.listRoleDefaults(target.roleId),
      ]);
      const assignmentByPermission = new Map(assignments.map((entry) => [entry.permission.id, entry.effect]));
      const roleDefaultByPermission = new Map(roleDefaults.map((entry) => [entry.permission.id, entry.effect]));
      const permissions = await Promise.all(definitions.map(async (permission) => {
        if (!permission.isActive) return { ...permission, allowed: false, reason: 'inactive-permission' };
        if (isProtected(permission)) {
          return { ...permission, allowed: target.role.name === 'superadmin', reason: 'protected-permission' };
        }
        if (permission.scope === 'global') {
          const userEffect = assignmentByPermission.get(permission.id);
          if (userEffect === 'deny') return { ...permission, allowed: false, reason: 'user-deny' };
          if (userEffect === 'allow') return { ...permission, allowed: true, reason: 'user-allow' };
          const roleEffect = roleDefaultByPermission.get(permission.id);
          return { ...permission, allowed: roleEffect === 'allow', reason: roleEffect ? 'role-default' : 'default-deny' };
        }
        if (!company) return { ...permission, allowed: false, reason: 'missing-company-id' };
        if (target.role.name === 'superadmin') return { ...permission, allowed: true, reason: 'superadmin-company-access' };
        const membership = await store.findCompanyMembership(target.id, company.id, permission.key);
        if (!membership) return { ...permission, allowed: false, reason: 'missing-company-membership' };
        if (membership.effect === 'deny') return { ...permission, allowed: false, reason: 'company-deny' };
        if (membership.effect === 'grant') return { ...permission, allowed: true, reason: 'company-allow' };
        const roleEffect = roleDefaultByPermission.get(permission.id);
        return { ...permission, allowed: roleEffect === 'allow', reason: roleEffect ? 'role-default' : 'default-deny' };
      }));
      return { user: { id: target.id, username: target.username, role: target.role.name }, companyId: company?.id ?? null, permissions };
    },
  };
}

export const permissionManagement = createPermissionManagementService(prismaStore);
