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
import { COMPANY_SCOPED_PERMISSIONS, PERMISSIONS } from '../lib/system-authorization-definitions.js';

export { PERMISSIONS } from '../lib/system-authorization-definitions.js';

export function hasRolePermission(role: string, permission: string): boolean {
  return PERMISSIONS[permission]?.includes(role) ?? false;
}

const COMPANY_SCOPED_PERMISSION_SET = new Set<string>(COMPANY_SCOPED_PERMISSIONS);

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
  if (!COMPANY_SCOPED_PERMISSION_SET.has(permission)) return false;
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
  const permissions = Object.keys(PERMISSIONS).filter((key) => !COMPANY_SCOPED_PERMISSION_SET.has(key));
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
