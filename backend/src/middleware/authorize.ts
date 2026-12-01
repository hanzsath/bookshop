import { Response, NextFunction } from 'express';
import { AuthRequest } from './authenticate.js';
import { prisma } from '../config/database.js';
import { viewerCompanyPermissionAllowed, viewerGlobalPermissionAllowed } from './viewer-access.js';
import {
  evaluateAnyCompanyPermission,
  evaluateGlobalPermission,
  isPermissionEvaluatorEnabled,
  type PermissionDecision,
} from '../lib/permission-evaluator.js';

export const PERMISSIONS: Record<string, string[]> = {
  'users:manage': ['superadmin'],
  'audit:view': ['superadmin', 'admin'],
  'sales:edit': ['superadmin', 'admin', 'user'],
  'sales:void': ['superadmin', 'admin'],
  'stock:adjust': ['superadmin', 'admin', 'user'],
  'sales:create': ['superadmin', 'admin', 'user'],
  'items:view': ['superadmin', 'admin', 'user', 'viewer'],
  'items:edit': ['superadmin', 'admin'],
  'salaries:enter': ['superadmin', 'admin'],
  'reports:view': ['superadmin', 'admin'],
  'finance:view': ['superadmin', 'admin'],

  'exports:create': ['superadmin', 'admin'],
  'students:view': ['superadmin', 'admin', 'user', 'viewer'],
  'students:edit': ['superadmin', 'admin', 'user'],
  'companies:edit': ['superadmin', 'admin'],
  'settings:edit': ['superadmin', 'admin'],
  'other-invoices:view': ['superadmin', 'admin', 'user', 'viewer'],
  'other-invoices:create': ['superadmin', 'admin', 'user'],
  'other-invoices:void': ['superadmin', 'admin'],
  'other-invoices:settings': ['superadmin', 'admin'],
};

export function hasRolePermission(role: string, permission: string): boolean {
  return PERMISSIONS[permission]?.includes(role) ?? false;
}

const COMPANY_SCOPED_PERMISSIONS = new Set([
  'students:view',
  'students:edit',
  'sales:create',
  'sales:edit',
  'sales:void',
]);

export async function checkAnyLegacyCompanyPermission(
  userId: string,
  role: string,
  permission: string,
  findMembershipEffects: (
    userId: string,
    permission: string,
  ) => Promise<Array<{ effect: string | null }>> = async (targetUserId, targetPermission) => {
    const memberships = await prisma.userCompany.findMany({
      where: { userId: targetUserId, company: { isActive: true } },
      include: {
        permissions: {
          where: { permission: targetPermission },
          select: { effect: true },
          take: 1,
        },
      },
    });
    return memberships.map(({ permissions }) => ({ effect: permissions[0]?.effect ?? null }));
  },
): Promise<boolean> {
  if (!COMPANY_SCOPED_PERMISSIONS.has(permission)) return false;
  if (role === 'viewer' && !viewerCompanyPermissionAllowed(permission)) return false;
  if (role === 'superadmin') return true;

  const memberships = await findMembershipEffects(userId, permission);

  return memberships.some(({ effect }) => {
    if (effect === 'deny') return false;
    if (effect === 'grant') return true;
    return hasRolePermission(role, permission);
  });
}

export async function checkGlobalPermission(
  userId: string,
  role: string,
  permission: string,
): Promise<PermissionDecision> {
  if (role === 'viewer' && !viewerGlobalPermissionAllowed(permission)) {
    return { allowed: false, reason: 'default-deny' };
  }
  if (isPermissionEvaluatorEnabled()) {
    return evaluateGlobalPermission(userId, permission);
  }

  const allowed = hasRolePermission(role, permission);
  return {
    allowed,
    reason: allowed ? 'role-default' : 'default-deny',
  };
}

export async function getAllowedGlobalPermissions(userId: string, role: string): Promise<string[]> {
  const permissions = Object.keys(PERMISSIONS).filter((key) => !COMPANY_SCOPED_PERMISSIONS.has(key));
  const decisions = await Promise.all(permissions.map((key) => checkGlobalPermission(userId, role, key)));
  return permissions.filter((_, index) => decisions[index].allowed);
}

export function authorize(permission: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    void checkGlobalPermission(req.user.id, req.user.role, permission)
      .then((result) => {
        if (!result.allowed) {
          const status = result.reason === 'unauthenticated' || result.reason === 'inactive-user'
            ? 401
            : 403;
          return res.status(status).json({ error: 'Forbidden' });
        }
        return next();
      })
      .catch(next);
  };
}

export function authorizeAnyCompany(permission: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    let check: Promise<PermissionDecision>;
    if (isPermissionEvaluatorEnabled()) {
      check = evaluateAnyCompanyPermission(req.user.id, permission);
    } else {
      check = checkAnyLegacyCompanyPermission(req.user.id, req.user.role, permission)
        .then((allowed) => ({
          allowed,
          reason: allowed ? 'company-allow' as const : 'default-deny' as const,
        }));
    }

    void check
      .then((result) => {
        if (!result.allowed) {
          const status = result.reason === 'unauthenticated' || result.reason === 'inactive-user'
            ? 401
            : 403;
          return res.status(status).json({ error: 'Forbidden' });
        }
        return next();
      })
      .catch(next);
  };
}
