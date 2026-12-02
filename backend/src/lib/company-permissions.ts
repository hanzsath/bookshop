import { prisma } from '../config/database.js';
import { hasRolePermission } from '../middleware/authorize.js';
import {
  evaluateCompanyPermission,
  isPermissionEvaluatorEnabled,
} from './permission-evaluator.js';
import { viewerCompanyPermissionAllowed } from '../middleware/viewer-access.js';
import { COMPANY_SCOPED_PERMISSIONS } from './system-authorization-definitions.js';

export const COMPANY_OVERRIDEABLE_PERMISSIONS = COMPANY_SCOPED_PERMISSIONS;

export type CompanyOverrideablePermission =
  (typeof COMPANY_OVERRIDEABLE_PERMISSIONS)[number];

interface CompanyPermissionInput {
  userId: string;
  role: string;
  companyId: string;
  permission: string;
}

export async function hasCompanyPermission({
  userId,
  role,
  companyId,
  permission,
}: CompanyPermissionInput): Promise<boolean> {
  if (role === 'viewer' && !viewerCompanyPermissionAllowed(permission)) return false;
  if (isPermissionEvaluatorEnabled()) {
    return (await evaluateCompanyPermission(userId, permission, companyId)).allowed;
  }

  // Unknown permissions are always denied.
  if (!permission || !COMPANY_OVERRIDEABLE_PERMISSIONS.includes(
    permission as CompanyOverrideablePermission
  )) {
    return false;
  }

  // Verify that the company exists and is active.
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { isActive: true },
  });

  if (!company || !company.isActive) {
    return false;
  }

  // Superadmin bypasses membership and role permission checks.
  if (role === 'superadmin') {
    return true;
  }

  // Company membership is mandatory for everyone else.
  const membership = await prisma.userCompany.findUnique({
    where: {
      userId_companyId: {
        userId,
        companyId,
      },
    },
    include: {
      permissions: {
        where: { permission },
        select: { effect: true },
        take: 1,
      },
    },
  });

  if (!membership) {
    return false;
  }

  const override = membership.permissions[0];

  if (override?.effect === 'deny') {
    return false;
  }

  if (override?.effect === 'grant') {
    return true;
  }

  // No override: inherit the existing global role permission.
  return hasRolePermission(role, permission);
}
