import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { z } from 'zod';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';
import {
  EmployeeCreateSchema,
  EmployeeUpdateSchema,
  normalizeNic,
} from './employee-rules.js';
import { withMaintenanceProtectedTransaction } from '../maintenance/maintenance-transactions.js';

const router = Router();
router.use(authenticate);

// ---- GET /api/employees ----
const EmployeeListQuerySchema = z.object({
  q: OptionalSearchTextSchema,
  filter: z.string().optional(),
}).passthrough();

router.get('/', authorize('salaries:enter'), validate(EmployeeListQuerySchema, 'query'), asyncHandler(async (req, res) => {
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
      { email: { contains: q, mode: 'insensitive' } },
      { nic: { contains: q, mode: 'insensitive' } },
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
}));

router.get('/:id', authorize('salaries:enter'), asyncHandler(async (req, res) => {
  const employee = await prisma.employee.findUnique({
    where: { id: req.params.id },
    include: {
      salaries: {
        orderBy: { salaryPeriod: 'desc' },
        take: 12,
        select: {
          id: true,
          salaryPeriod: true,
          fullDays: true,
          halfDays: true,
          garmentDays: true,
          fullDayRate: true,
          halfDayRate: true,
          garmentDayRate: true,
          bonus: true,
          amount: true,
          status: true,
          paidAt: true,
        },
      },
      _count: { select: { salaries: true } },
    },
  });
  if (!employee) return res.status(404).json({ error: 'Employee not found' });

  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const attendance = await prisma.employeeAttendance.findMany({
    where: {
      employeeId: employee.id,
      attendanceDate: { gte: start, lt: end },
    },
    select: { status: true },
  });
  const attendanceSummary = {
    fullDays: attendance.filter((record) => record.status === 'FULL_DAY').length,
    halfDays: attendance.filter((record) => record.status === 'HALF_DAY').length,
    garmentDays: attendance.filter((record) => record.status === 'GARMENT_DAY').length,
    absentDays: attendance.filter((record) => record.status === 'ABSENT').length,
  };
  const salaryPeriod = start.toISOString().slice(0, 10);
  const currentSalary = employee.salaries.find(
    (salary) => salary.salaryPeriod.toISOString().slice(0, 10) === salaryPeriod,
  ) ?? null;

  res.json({ ...employee, attendanceSummary, currentSalary });
}));

// ---- POST /api/employees ----
router.post('/', authorize('salaries:enter'), validate(EmployeeCreateSchema), asyncHandler(async (req: AuthRequest, res) => {
  try {
    const employee = await withMaintenanceProtectedTransaction(async (tx) => {
      const employee = await tx.employee.create({
        data: {
          employeeNumber: req.body.employeeNumber,
          fullName: req.body.fullName,
          nic: normalizeNic(req.body.nic),
          phone: req.body.phone || null,
          email: req.body.email || null,
          address: req.body.address || null,
          jobTitle: req.body.jobTitle || null,
          dateJoined: req.body.dateJoined
            ? new Date(`${req.body.dateJoined}T00:00:00.000Z`)
            : null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'employee.created',
          entityType: 'employee',
          entityId: employee.id,
          details: { employeeNumber: employee.employeeNumber },
        },
      });
      return employee;
    });

    res.status(201).json(employee);
  } catch (e: any) {
    if (e.code === 'P2002') {
      const target = Array.isArray(e.meta?.target) ? e.meta.target.join(',') : String(e.meta?.target ?? '');
      return res.status(409).json({
        error: target.includes('nic')
          ? 'NIC number is already assigned to another employee.'
          : 'Employee number already exists.',
      });
    }
    throw e;
  }
}));

// ---- PATCH /api/employees/:id ----
router.patch('/:id', authorize('salaries:enter'), validate(EmployeeUpdateSchema), asyncHandler(async (req: AuthRequest, res) => {
  try {
    const employee = await withMaintenanceProtectedTransaction(async (tx) => {
      const employee = await tx.employee.update({
        where: { id: req.params.id },
        data: {
          fullName: req.body.fullName,
          nic: req.body.nic === undefined ? undefined : normalizeNic(req.body.nic),
          phone: req.body.phone === '' ? null : req.body.phone,
          email: req.body.email === '' ? null : req.body.email,
          address: req.body.address,
          jobTitle: req.body.jobTitle,
          dateJoined: req.body.dateJoined === undefined
            ? undefined
            : req.body.dateJoined
              ? new Date(`${req.body.dateJoined}T00:00:00.000Z`)
              : null,
          isActive: req.body.isActive,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'employee.updated',
          entityType: 'employee',
          entityId: employee.id,
          details: req.body,
        },
      });
      return employee;
    });

    res.json(employee);
  } catch (e: any) {
    if (e.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    if (e.code === 'P2002') return res.status(409).json({ error: 'NIC number is already assigned to another employee.' });
    throw e;
  }
}));

// ---- DELETE /api/employees/:id ----
router.delete('/:id', authorize('salaries:enter'), asyncHandler(async (req: AuthRequest, res) => {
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

  await withMaintenanceProtectedTransaction(async (tx) => {
    await tx.employee.delete({ where: { id: req.params.id } });

    await tx.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'employee.deleted',
        entityType: 'employee',
        entityId: employee.id,
        details: { employeeNumber: employee.employeeNumber, fullName: employee.fullName },
      },
    });
  });

  res.json({ ok: true });
}));

export default router;
