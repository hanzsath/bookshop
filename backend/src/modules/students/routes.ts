import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { authorizeCompany } from '../../middleware/authorize-company.js';
import { validate } from '../../middleware/validate.js';
import { PaginationQuerySchema } from '../../lib/pagination.js';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';
import { findStudentNumberConflict } from './student-identity.js';
import { studentPageOrderQuery } from './student-order.js';
import { projectViewerStudent } from './viewer-student-projection.js';

const router = Router();
router.use(authenticate);

// ----------------------------------------------------------------
// Schemas
// ----------------------------------------------------------------

const CreateSchema = z.object({
  companyId: z.string().uuid(),
  studentNumber: z.string().trim().min(1).max(50),
  barcode: z.string().trim().min(1).max(100),
  fullName: z.string().trim().max(200).optional().default(''),
  phone: z.string().max(30).optional().nullable(),
  email: z
    .string()
    .email()
    .max(254)
    .optional()
    .nullable()
    .or(z.literal('')),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const UpdateSchema = z.object({
  studentNumber: z.string().trim().min(1).max(50).optional(),
  barcode: z
    .union([z.string().trim().max(100), z.null()])
    .optional(),
  fullName: z.string().trim().max(200).optional(),
  phone: z.string().max(30).optional().nullable(),
  email: z
    .string()
    .email()
    .max(254)
    .optional()
    .nullable()
    .or(z.literal('')),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  // companyId is intentionally excluded: moving students would affect
  // their historical sales relationships.
});

const SearchSchema = z.object({
  q: OptionalSearchTextSchema,
  companyId: z.string().uuid(),
  includeInactive: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
}).merge(PaginationQuerySchema);

// ----------------------------------------------------------------
// GET / — list / search students
// ----------------------------------------------------------------

router.get(
  '/',
  validate(SearchSchema, 'query'),
  authorizeCompany('students:view', (req) =>
    (req.query as any).companyId
  ),
  asyncHandler(async (req, res) => {
    const { q, companyId, includeInactive, limit, offset } =
      SearchSchema.parse(req.query);

    const where: any = {};
    if (!includeInactive) where.isActive = true;
    if (companyId) where.companyId = companyId;
    if (q) {
      where.OR = [
        { studentNumber: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
        { fullName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [orderedIds, total] = await Promise.all([
      prisma.$queryRaw<Array<{ id: string }>>(studentPageOrderQuery({
        companyId,
        q,
        includeInactive,
        limit,
        offset,
      })),
      prisma.student.count({ where }),
    ]);

    const pageItems = orderedIds.length
      ? await prisma.student.findMany({
          where: { id: { in: orderedIds.map(({ id }) => id) } },
          include: { company: true },
        })
      : [];
    const itemsById = new Map(pageItems.map((student) => [student.id, student]));
    const items = orderedIds.flatMap(({ id }) => {
      const student = itemsById.get(id);
      return student ? [student] : [];
    });

    res.json({ items, total, limit, offset });
  })
);

// ----------------------------------------------------------------
// POST / — create student
// ----------------------------------------------------------------

router.post(
  '/',
  validate(CreateSchema),
  authorizeCompany('students:edit', (req) =>
    (req.body as any).companyId
  ),
  asyncHandler(async (req: AuthRequest, res) => {
    const {
      companyId,
      studentNumber,
      barcode,
      fullName,
      phone,
      email,
      address,
      notes,
    } = req.body;

    // Guard: company must exist and be active
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return res.status(400).json({ error: 'Company not found' });
    }
    if (!company.isActive) {
      return res.status(400).json({
        error: `Cannot add students to an inactive company (${company.name}). Activate it first.`,
      });
    }

    try {
      const student = await prisma.$transaction(async (tx) => {
        const duplicate = await findStudentNumberConflict(tx, {
          companyId,
          studentNumber: studentNumber.trim(),
        });
        if (duplicate) {
          return null;
        }

        const student = await tx.student.create({
          data: {
            companyId,
            studentNumber: studentNumber.trim(),
            barcode: barcode.trim(),
            fullName: fullName || '',
            phone: phone || null,
            email: email === '' ? null : email || null,
            address: address || null,
            notes: notes || null,
          },
          include: { company: true },
        });

        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: 'student.created',
            entityType: 'student',
            entityId: student.id,
            details: {
              companyId,
              companyCode: company.code,
              studentNumber: student.studentNumber,
            },
          },
        });
        return student;
      });

      if (!student) {
        return res.status(409).json({
          error: 'Student number already exists in this company.',
        });
      }

      res.status(201).json(student);
    } catch (e: any) {
      if (e.code === 'P2002') {
        return res.status(409).json({
          error: 'Student number already exists in this company.',
        });
      }
      throw e;
    }
  })
);

// ----------------------------------------------------------------
// GET /:id — single student
// ----------------------------------------------------------------

router.get('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const student = await prisma.student.findUnique({
    where: { id: req.params.id },
    include: {
      company: true,
      sales: {
        orderBy: { createdAt: 'desc' },
        include: {
          items: { include: { item: true } },
        },
      },
    },
  });

  if (!student) return res.status(404).json({ error: 'Not found' });

  const allowed = await hasCompanyPermission({
    userId: req.user!.id,
    role: req.user!.role,
    companyId: student.companyId,
    permission: 'students:view',
  });

  if (!allowed) {
    return res.status(403).json({
      error: 'You do not have permission to access this student',
    });
  }

  res.json(req.user!.role === 'viewer' ? projectViewerStudent(student) : student);
}));

// ----------------------------------------------------------------
// PATCH /:id — update student (no company change)
// ----------------------------------------------------------------

router.patch(
  '/:id',
  validate(UpdateSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { id } = req.params;

    const existing = await prisma.student.findUnique({
      where: { id },
      include: { company: true },
    });
    if (!existing) return res.status(404).json({ error: 'Not found' });

    const allowed = await hasCompanyPermission({
      userId: req.user!.id,
      role: req.user!.role,
      companyId: existing.companyId,
      permission: 'students:edit',
    });

    if (!allowed) {
      return res.status(403).json({
        error: 'You do not have permission to edit this student',
      });
    }

    // Student number must be unique within the company.
    if (
      req.body.studentNumber !== undefined &&
      req.body.studentNumber.trim() !== existing.studentNumber
    ) {
      const duplicate = await findStudentNumberConflict(prisma, {
        companyId: existing.companyId,
        studentNumber: req.body.studentNumber.trim(),
        excludeStudentId: id,
      });

      if (duplicate) {
        return res.status(409).json({
          error: 'Student number already exists in this company.',
        });
      }
    }

    try {
      const student = await prisma.$transaction(async (tx) => {
        const student = await tx.student.update({
          where: { id },
          data: {
            studentNumber: req.body.studentNumber?.trim(),
            barcode:
              req.body.barcode === undefined
                ? undefined
                : req.body.barcode?.trim() || null,
            fullName: req.body.fullName?.trim(),
            phone: req.body.phone === '' ? null : req.body.phone,
            email: req.body.email === '' ? null : req.body.email,
            address: req.body.address,
            notes: req.body.notes,
            isActive: req.body.isActive,
          },
          include: { company: true },
        });

        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: 'student.updated',
            entityType: 'student',
            entityId: id,
            details: req.body,
          },
        });
        return student;
      });

      res.json(student);
    } catch (e: any) {
      if (e.code === 'P2025') {
        return res.status(404).json({ error: 'Not found' });
      }

      if (e.code === 'P2002') {
        return res.status(409).json({
          error: 'Student number already exists in this company.',
        });
      }

      throw e;
    }
  })
);

export default router;
