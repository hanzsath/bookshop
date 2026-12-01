import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { validate } from '../../middleware/validate.js';
import { assignActiveUsersToCompany } from '../../lib/company-assignments.js';
import { projectViewerCompany } from './viewer-company-projection.js';

const router = Router();
router.use(authenticate);

// Shared validator for monetary values stored as NUMERIC(12,2).
const packingChargeSchema = z.coerce
  .number()
  .finite()
  .min(0)
  .max(100000)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-8, {
    message: 'Packing charge must have no more than 2 decimal places',
  });

const CreateSchema = z.object({
  code: z.string().min(1).max(30).regex(/^[A-Z0-9_-]+$/),
  name: z.string().min(1).max(120),
  notes: z.string().optional().nullable(),
  packingChargeEnabled: z.boolean().optional(),
  packingCharge: packingChargeSchema.optional(),
});

const UpdateSchema = z.object({
  code: z.string().min(1).max(30).regex(/^[A-Z0-9_-]+$/).optional(),
  name: z.string().min(1).max(120).optional(),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  packingChargeEnabled: z.boolean().optional(),
  packingCharge: packingChargeSchema.optional(),
});

router.get('/', asyncHandler(async (req: AuthRequest, res) => {
  const filter = (req.query.filter as string) || 'all';

  const where: any = {};
  if (filter === 'active') where.isActive = true;
  else if (filter === 'inactive') where.isActive = false;

  // Non-superadmins only see companies assigned to their account.
  if (req.user!.role !== 'superadmin') {
    where.userAccess = {
      some: {
        userId: req.user!.id,
        permissions: {
          none: {
            permission: 'students:view',
            effect: 'deny',
          },
        },
      },
    };
  }

  const companies = await prisma.company.findMany({
    where,
    orderBy: { name: 'asc' },
    include: { _count: { select: { students: true } } },
  });
  const accessibleCompanies = await Promise.all(
    companies.map(async (company) => {
      const allowed = await hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId: company.id,
        permission: 'students:view',
      });
      if (!allowed) return null;
      const keys = ['students:edit', 'sales:create', 'sales:void'] as const;
      const decisions = await Promise.all(keys.map((permission) => hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId: company.id,
        permission,
      })));
      return { ...company, permissions: keys.filter((_, index) => decisions[index]) };
    }),
  );
  const result = accessibleCompanies.filter((company) => company !== null);
  res.json(req.user!.role === 'viewer'
    ? result.map((company) => projectViewerCompany(company))
    : result);
}));

router.post('/', authorize('companies:edit'), validate(CreateSchema), asyncHandler(async (req, res) => {
  try {
    const company = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({ data: req.body });
      await assignActiveUsersToCompany(tx, company.id);
      await tx.auditLog.create({
        data: {
          userId: (req as any).user.id,
          action: 'company.created',
          entityType: 'company',
          entityId: company.id,
          details: {
            code: company.code,
            name: company.name,
            packingChargeEnabled: company.packingChargeEnabled,
            packingCharge: Number(company.packingCharge),
          },
        },
      });
      return company;
    });

    res.status(201).json(company);
  } catch (e: any) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Company code already exists' });
    throw e;
  }
}));

router.get('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const company = await prisma.company.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { students: true, sales: true } } },
  });
  if (!company) return res.status(404).json({ error: 'Not found' });

  const allowed = await hasCompanyPermission({
    userId: req.user!.id,
    role: req.user!.role,
    companyId: company.id,
    permission: 'students:view',
  });

  if (!allowed) {
    return res.status(403).json({
      error: 'You do not have permission to access this company',
    });
  }

  res.json(company);
}));

router.patch('/:id', authorize('companies:edit'), validate(UpdateSchema), asyncHandler(async (req, res) => {
  try {
    const company = await prisma.$transaction(async (tx) => {
      const before = await tx.company.findUnique({
        where: { id: req.params.id },
      });

      if (!before) return null;

      const company = await tx.company.update({
        where: { id: req.params.id },
        data: req.body,
      });

      await tx.auditLog.create({
        data: {
          userId: (req as any).user.id,
          action: 'company.updated',
          entityType: 'company',
          entityId: company.id,
          details: req.body,
        },
      });

      const packingSettingsChanged =
        req.body.packingChargeEnabled !== undefined ||
        req.body.packingCharge !== undefined;

      if (packingSettingsChanged) {
        await tx.auditLog.create({
          data: {
            userId: (req as any).user.id,
            action: 'company.packing_settings_updated',
            entityType: 'company',
            entityId: company.id,
            details: {
              before: {
                packingChargeEnabled: before.packingChargeEnabled,
                packingCharge: Number(before.packingCharge),
              },
              after: {
                packingChargeEnabled: company.packingChargeEnabled,
                packingCharge: Number(company.packingCharge),
              },
            },
          },
        });
      }
      return company;
    });

    if (!company) return res.status(404).json({ error: 'Not found' });
    res.json(company);
  } catch (e: any) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Company code already exists' });
    if (e.code === 'P2025') return res.status(404).json({ error: 'Not found' });
    throw e;
  }
}));

// Soft delete — deactivates the company. Refuses if it has students.
router.delete('/:id', authorize('companies:edit'), asyncHandler(async (req, res) => {
  const company = await prisma.company.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { students: true } } },
  });
  if (!company) return res.status(404).json({ error: 'Not found' });

  if (company._count.students > 0) {
    return res.status(409).json({
      error: `Cannot delete — ${company._count.students} student(s) are still registered under this company. Deactivate them or reassign first.`,
    });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updated = await tx.company.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });

    await tx.auditLog.create({
      data: {
        userId: (req as any).user.id,
        action: 'company.deactivated',
        entityType: 'company',
        entityId: updated.id,
        details: { code: updated.code, name: updated.name },
      },
    });
    return updated;
  });

  res.json({ ok: true, company: updated });
}));

export default router;
