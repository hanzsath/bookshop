import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { COMPANY_OVERRIDEABLE_PERMISSIONS } from '../../lib/company-permissions.js';
import globalPermissionRoutes from './global-routes.js';
import { withMaintenanceProtectedTransaction } from '../maintenance/maintenance-transactions.js';

const router = Router();

router.use(authenticate);
router.use(globalPermissionRoutes);
router.use(authorize('users:manage'));

const PermissionEffectSchema = z.enum(['inherit', 'grant', 'deny']);

const UpdateCompanyAccessSchema = z.object({
  access: z.boolean(),
  permissions: z.object({
    'students:view': PermissionEffectSchema,
    'students:edit': PermissionEffectSchema,
    'sales:create': PermissionEffectSchema,
    'sales:edit': PermissionEffectSchema,
    'sales:void': PermissionEffectSchema,
  }).strict(),
}).strict();

// GET /api/permissions — users and active companies for the manager.
router.get('/', asyncHandler(async (_req, res) => {
  const [users, companies] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ isActive: 'desc' }, { displayName: 'asc' }],
      select: {
        id: true,
        username: true,
        displayName: true,
        isActive: true,
        role: { select: { name: true } },
      },
    }),
    prisma.company.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
      },
    }),
  ]);

  res.json({
    users,
    companies,
    permissions: COMPANY_OVERRIDEABLE_PERMISSIONS,
  });
}));

// GET /api/permissions/:userId — current company access and overrides.
router.get('/:userId', asyncHandler(async (req, res) => {
  const userId = req.params.userId;

  if (!z.string().uuid().safeParse(userId).success) {
    return res.status(400).json({ error: 'Invalid user ID' });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      isActive: true,
      role: { select: { name: true } },
    },
  });

  if (!user) return res.status(404).json({ error: 'User not found' });

  if (user.role.name === 'superadmin') {
    return res.status(400).json({
      error: 'Superadmin access is global and cannot be restricted by company',
    });
  }

  const [companies, memberships] = await Promise.all([
    prisma.company.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    }),
    prisma.userCompany.findMany({
      where: { userId },
      include: {
        permissions: {
          select: { permission: true, effect: true },
        },
      },
    }),
  ]);

  const membershipByCompany = new Map(
    memberships.map((membership) => [membership.companyId, membership])
  );

  res.json({
    user,
    companies: companies.map((company) => {
      const membership = membershipByCompany.get(company.id);
      const overrides: Record<string, string> = {};

      for (const permission of COMPANY_OVERRIDEABLE_PERMISSIONS) {
        overrides[permission] = 'inherit';
      }

      for (const override of membership?.permissions ?? []) {
        if (COMPANY_OVERRIDEABLE_PERMISSIONS.includes(
          override.permission as typeof COMPANY_OVERRIDEABLE_PERMISSIONS[number]
        )) {
          overrides[override.permission] = override.effect;
        }
      }

      return {
        ...company,
        access: Boolean(membership),
        permissions: overrides,
      };
    }),
  });
}));

// PUT /api/permissions/:userId/companies/:companyId
router.put(
  '/:userId/companies/:companyId',
  asyncHandler(async (req: AuthRequest, res) => {
    const { userId, companyId } = req.params;

    if (
      !z.string().uuid().safeParse(userId).success ||
      !z.string().uuid().safeParse(companyId).success
    ) {
      return res.status(400).json({ error: 'Invalid user or company ID' });
    }

    const parsed = UpdateCompanyAccessSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid permission settings',
        details: parsed.error.flatten(),
      });
    }

    const body = parsed.data;

    const [target, company] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          role: { select: { name: true } },
        },
      }),
      prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, code: true, name: true, isActive: true },
      }),
    ]);

    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role.name === 'superadmin') {
      return res.status(400).json({
        error: 'Superadmin access is global and cannot be restricted by company',
      });
    }
    if (!company || !company.isActive) {
      return res.status(404).json({ error: 'Active company not found' });
    }

    const result = await withMaintenanceProtectedTransaction(async (tx) => {
      const existing = await tx.userCompany.findUnique({
        where: {
          userId_companyId: { userId, companyId },
        },
        include: {
          permissions: {
            select: { permission: true, effect: true },
          },
        },
      });

      const beforePermissions: Record<string, string> = {};
      for (const permission of COMPANY_OVERRIDEABLE_PERMISSIONS) {
        beforePermissions[permission] = 'inherit';
      }
      for (const override of existing?.permissions ?? []) {
        if (permissionIsSupported(override.permission)) {
          beforePermissions[override.permission] = override.effect;
        }
      }

      const beforeAccess = Boolean(existing);
      const permissionsChanged =
        body.access &&
        COMPANY_OVERRIDEABLE_PERMISSIONS.some(
          (permission) =>
            beforePermissions[permission] !== body.permissions[permission]
        );
      const changed = beforeAccess !== body.access || permissionsChanged;

      if (body.access) {
        await tx.userCompany.upsert({
          where: {
            userId_companyId: { userId, companyId },
          },
          create: { userId, companyId },
          update: {},
        });

        for (const permission of COMPANY_OVERRIDEABLE_PERMISSIONS) {
          const effect = body.permissions[permission];

          if (effect === 'inherit') {
            await tx.userCompanyPermission.deleteMany({
              where: { userId, companyId, permission },
            });
          } else {
            await tx.userCompanyPermission.upsert({
              where: {
                userId_companyId_permission: {
                  userId,
                  companyId,
                  permission,
                },
              },
              create: { userId, companyId, permission, effect },
              update: { effect },
            });
          }
        }
      } else {
        await tx.userCompany.deleteMany({
          where: { userId, companyId },
        });
      }

      if (changed) {
        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: 'permissions.company_access.updated',
            entityType: 'user_company',
            entityId: userId,
            details: {
              targetUsername: target.username,
              companyId,
              companyCode: company.code,
              companyName: company.name,
              before: {
                access: beforeAccess,
                permissions: beforePermissions,
              },
              after: {
                access: body.access,
                permissions: body.access
                  ? body.permissions
                  : {
                      'students:view': 'inherit',
                      'students:edit': 'inherit',
                      'sales:create': 'inherit',
                      'sales:edit': 'inherit',
                      'sales:void': 'inherit',
                    },
              },
            },
          },
        });
      }

      return { changed };
    });

    res.json({
      ok: true,
      changed: result.changed,
      access: body.access,
      permissions: body.access ? body.permissions : null,
    });
  })
);

function permissionIsSupported(
  permission: string
): permission is typeof COMPANY_OVERRIDEABLE_PERMISSIONS[number] {
  return (COMPANY_OVERRIDEABLE_PERMISSIONS as readonly string[]).includes(permission);
}

export default router;
