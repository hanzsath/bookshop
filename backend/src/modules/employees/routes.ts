import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

// ---- GET /api/employees ----
router.get('/', authorize('salaries:enter'), async (req, res) => {
  const q = (req.query.q as string) || '';
  const filter = (req.query.filter as string) || 'all'; // all | active | inactive

  const where: any = {};
  if (filter === 'active') where.isActive = true;
  if (filter === 'inactive') where.isActive = false;
  if (q) {
    where.OR = [
      { employeeNumber: { contains: q, mode: 'insensitive' } },
      { fullName: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q, mode: 'insensitive' } },
    ];
  }

  const employees = await prisma.employee.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
    include: {
      _count: { select: { salaries: true } },
    },
  });

  res.json(employees);
});

// ---- POST /api/employees ----
const CreateSchema = z.object({
  employeeNumber: z.string().min(1).max(40),
  fullName: z.string().min(1).max(200),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().max(254).optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  jobTitle: z.string().max(100).optional().nullable(),
  dateJoined: z.string().optional().nullable(), // YYYY-MM-DD
});

router.post('/', authorize('salaries:enter'), validate(CreateSchema), async (req: AuthRequest, res) => {
  try {
    const employee = await prisma.employee.create({
      data: {
        employeeNumber: req.body.employeeNumber.trim(),
        fullName: req.body.fullName.trim(),
        phone: req.body.phone || null,
        email: req.body.email || null,
        address: req.body.address || null,
        jobTitle: req.body.jobTitle || null,
        dateJoined: req.body.dateJoined ? new Date(req.body.dateJoined) : null,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'employee.created',
        entityType: 'employee',
        entityId: employee.id,
        details: { employeeNumber: employee.employeeNumber },
      },
    });

    res.status(201).json(employee);
  } catch (e: any) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Employee number already exists' });
    throw e;
  }
});

// ---- PATCH /api/employees/:id ----
const UpdateSchema = z.object({
  fullName: z.string().min(1).max(200).optional(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().max(254).optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  jobTitle: z.string().max(100).optional().nullable(),
  dateJoined: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

router.patch('/:id', authorize('salaries:enter'), validate(UpdateSchema), async (req: AuthRequest, res) => {
  try {
    const employee = await prisma.employee.update({
      where: { id: req.params.id },
      data: {
        fullName: req.body.fullName?.trim(),
        phone: req.body.phone === '' ? null : req.body.phone,
        email: req.body.email === '' ? null : req.body.email,
        address: req.body.address,
        jobTitle: req.body.jobTitle,
        dateJoined: req.body.dateJoined ? new Date(req.body.dateJoined) : undefined,
        isActive: req.body.isActive,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'employee.updated',
        entityType: 'employee',
        entityId: employee.id,
        details: req.body,
      },
    });

    res.json(employee);
  } catch (e: any) {
    if (e.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    throw e;
  }
});

// ---- DELETE /api/employees/:id ----
router.delete('/:id', authorize('salaries:enter'), async (req: AuthRequest, res) => {
  const employee = await prisma.employee.findUnique({
    where: { id: req.params.id },
    include: {
      _count: {
        select: {
          salaries: true,
          attendance: true,
        },
      },
    },
  });
  if (!employee) return res.status(404).json({ error: 'Employee not found' });

  if (employee._count.salaries > 0 || employee._count.attendance > 0) {
    return res.status(409).json({
      error: `Cannot delete — this employee has ${employee._count.salaries} salary record(s) and ${employee._count.attendance} attendance record(s). Deactivate instead.`,
    });
  }

  await prisma.employee.delete({ where: { id: req.params.id } });

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'employee.deleted',
      entityType: 'employee',
      entityId: employee.id,
      details: { employeeNumber: employee.employeeNumber, fullName: employee.fullName },
    },
  });

  res.json({ ok: true });
});

export default router;
