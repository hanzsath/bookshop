import { prisma } from '../config/database.js';
import { SYSTEM_PROTECTED_PERMISSIONS } from './system-authorization-definitions.js';

export type PermissionDecisionReason =
  | 'unauthenticated'
  | 'inactive-user'
  | 'unknown-permission'
  | 'inactive-permission'
  | 'protected-permission'
  | 'missing-company-id'
  | 'invalid-company-id'
  | 'scope-mismatch'
  | 'missing-company-membership'
  | 'inactive-company'
  | 'user-deny'
  | 'company-deny'
  | 'user-allow'
  | 'company-allow'
  | 'role-default'
  | 'superadmin-company-access'
  | 'default-deny';

export interface PermissionDecision {
  allowed: boolean;
  reason: PermissionDecisionReason;
}

interface PermissionUser {
  id: string;
  isActive: boolean;
  roleId: number;
  role: { name: string };
}

interface PermissionDefinition {
  id: string;
  key: string;
  scope: string;
  isProtected: boolean;
  isActive: boolean;
}

export interface PermissionDataSource {
  findUser(userId: string): Promise<PermissionUser | null>;
  findPermission(key: string): Promise<PermissionDefinition | null>;
  findUserAssignment(userId: string, permissionId: string): Promise<string | null>;
  findRoleDefault(roleId: number, permissionId: string): Promise<string | null>;
  findCompany(companyId: string): Promise<{ isActive: boolean } | null>;
  findActiveCompanyIds(userId: string): Promise<string[]>;
  findCompanyMembership(
    userId: string,
    companyId: string,
    permission: string,
  ): Promise<{ effect: string | null } | null>;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const prismaPermissionDataSource: PermissionDataSource = {
  async findUser(userId) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isActive: true,
        roleId: true,
        role: { select: { name: true } },
      },
    });
  },
  async findPermission(key) {
    return prisma.permissionDefinition.findUnique({
      where: { key },
      select: { id: true, key: true, scope: true, isProtected: true, isActive: true },
    });
  },
  async findUserAssignment(userId, permissionId) {
    const assignment = await prisma.userPermissionAssignment.findUnique({
      where: { userId_permissionId: { userId, permissionId } },
      select: { effect: true },
    });
    return assignment?.effect ?? null;
  },
  async findRoleDefault(roleId, permissionId) {
    const roleDefault = await prisma.rolePermissionDefault.findUnique({
      where: { roleId_permissionId: { roleId, permissionId } },
      select: { effect: true },
    });
    return roleDefault?.effect ?? null;
  },
  async findCompany(companyId) {
    return prisma.company.findUnique({
      where: { id: companyId },
      select: { isActive: true },
    });
  },
  async findActiveCompanyIds(userId) {
    const memberships = await prisma.userCompany.findMany({
      where: { userId, company: { isActive: true } },
      select: { companyId: true },
    });
    return memberships.map(({ companyId }) => companyId);
  },
  async findCompanyMembership(userId, companyId, permission) {
    const membership = await prisma.userCompany.findUnique({
      where: { userId_companyId: { userId, companyId } },
      include: {
        permissions: {
          where: { permission },
          select: { effect: true },
          take: 1,
        },
      },
    });
    if (!membership) return null;
    return { effect: membership.permissions[0]?.effect ?? null };
  },
};

function decision(allowed: boolean, reason: PermissionDecisionReason): PermissionDecision {
  return { allowed, reason };
}

function roleDefaultDecision(effect: string | null): PermissionDecision {
  if (effect === 'allow') return decision(true, 'role-default');
  if (effect === 'deny') return decision(false, 'role-default');
  return decision(false, 'default-deny');
}

export function createPermissionEvaluator(source: PermissionDataSource) {
  async function loadIdentity(
    userId: string | null | undefined,
  ): Promise<{ user: PermissionUser } | { error: PermissionDecision }> {
    if (!userId) return { error: decision(false, 'unauthenticated') };
    const user = await source.findUser(userId);
    if (!user || !user.isActive) {
      return { error: decision(false, 'inactive-user') };
    }
    return { user };
  }

  async function loadPermission(
    key: string,
  ): Promise<{ permission: PermissionDefinition } | { error: PermissionDecision }> {
    if (!key) return { error: decision(false, 'unknown-permission') };
    const permission = await source.findPermission(key);
    if (!permission) return { error: decision(false, 'unknown-permission') };
    if (!permission.isActive) {
      return { error: decision(false, 'inactive-permission') };
    }
    return { permission };
  }

  function isProtected(permission: PermissionDefinition) {
    return SYSTEM_PROTECTED_PERMISSIONS.has(permission.key) || permission.isProtected;
  }

  function protectedDecision(roleName: string): PermissionDecision {
    return decision(roleName === 'superadmin', 'protected-permission');
  }

  async function evaluateCompanyWithContext(
    user: PermissionUser,
    permission: PermissionDefinition,
    companyId: string | null | undefined,
  ): Promise<PermissionDecision> {
    if (permission.scope !== 'company') return decision(false, 'scope-mismatch');
    if (user.role.name === 'viewer' && permission.key !== 'students:view') return decision(false, 'default-deny');
    if (!companyId) return decision(false, 'missing-company-id');
    if (!UUID_PATTERN.test(companyId)) return decision(false, 'invalid-company-id');

    const company = await source.findCompany(companyId);
    if (!company?.isActive) return decision(false, 'inactive-company');

    if (isProtected(permission)) return protectedDecision(user.role.name);

    // Preserve the established all-company Superadmin exception.
    if (user.role.name === 'superadmin') {
      return decision(true, 'superadmin-company-access');
    }

    const membership = await source.findCompanyMembership(user.id, companyId, permission.key);
    if (!membership) return decision(false, 'missing-company-membership');

    if (membership.effect === 'deny') return decision(false, 'company-deny');
    if (membership.effect === 'grant') return decision(true, 'company-allow');

    const roleDefault = await source.findRoleDefault(user.roleId, permission.id);
    return roleDefaultDecision(roleDefault);
  }

  async function evaluateGlobal(
    userId: string | null | undefined,
    permissionKey: string,
  ): Promise<PermissionDecision> {
    const identity = await loadIdentity(userId);
    if ('error' in identity) return identity.error;

    const permissionResult = await loadPermission(permissionKey);
    if ('error' in permissionResult) return permissionResult.error;
    const { user } = identity;
    const { permission } = permissionResult;

    if (permission.scope !== 'global') return decision(false, 'scope-mismatch');
    if (user.role.name === 'viewer') return decision(false, 'default-deny');
    if (isProtected(permission)) return protectedDecision(user.role.name);

    const assignment = await source.findUserAssignment(user.id, permission.id);
    if (assignment === 'deny') return decision(false, 'user-deny');
    if (assignment === 'allow') return decision(true, 'user-allow');

    const roleDefault = await source.findRoleDefault(user.roleId, permission.id);
    return roleDefaultDecision(roleDefault);
  }

  async function evaluateCompany(
    userId: string | null | undefined,
    permissionKey: string,
    companyId: string | null | undefined,
  ): Promise<PermissionDecision> {
    const identity = await loadIdentity(userId);
    if ('error' in identity) return identity.error;

    const permissionResult = await loadPermission(permissionKey);
    if ('error' in permissionResult) return permissionResult.error;
    return evaluateCompanyWithContext(identity.user, permissionResult.permission, companyId);
  }

  async function evaluateAnyCompany(
    userId: string | null | undefined,
    permissionKey: string,
  ): Promise<PermissionDecision> {
    const identity = await loadIdentity(userId);
    if ('error' in identity) return identity.error;

    const permissionResult = await loadPermission(permissionKey);
    if ('error' in permissionResult) return permissionResult.error;
    const { user } = identity;
    const { permission } = permissionResult;

    if (permission.scope !== 'company') return decision(false, 'scope-mismatch');
    if (isProtected(permission)) return protectedDecision(user.role.name);
    if (user.role.name === 'superadmin') {
      return decision(true, 'superadmin-company-access');
    }

    const companyIds = await source.findActiveCompanyIds(user.id);
    if (companyIds.length === 0) {
      return decision(false, 'missing-company-membership');
    }

    // This evaluation uses one identity and permission-definition snapshot.
    // Company status, membership effects, and role defaults are still read per
    // company so authorization changes in those records retain their existing
    // per-company evaluation behavior.
    const results = await Promise.all(companyIds.map((companyId) =>
      evaluateCompanyWithContext(user, permission, companyId),
    ));
    return results.find((result) => result.allowed)
      ?? results.find((result) => result.reason === 'company-deny')
      ?? decision(false, 'default-deny');
  }

  return { evaluateGlobal, evaluateCompany, evaluateAnyCompany };
}

const evaluator = createPermissionEvaluator(prismaPermissionDataSource);

export const evaluateGlobalPermission = evaluator.evaluateGlobal;
export const evaluateCompanyPermission = evaluator.evaluateCompany;
export const evaluateAnyCompanyPermission = evaluator.evaluateAnyCompany;
export const isPermissionEvaluatorEnabled = () =>
  process.env.PERMISSION_EVALUATOR_ENABLED === 'true';
