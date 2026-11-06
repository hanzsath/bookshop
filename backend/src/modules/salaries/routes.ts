import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

// ---- GET /api/salaries?period=YYYY-MM&status=...&employeeId=... ----
router.get('/', authorize('salaries:enter'), async (req, res) => {
  const period = req.query.period as string | undefined; // "2026-10"
  const status = req.query.status as string | undefined;
  const employeeId = req.query.employeeId as string | undefined;

  const where: any = {};
  if (employeeId) where.employeeId = employeeId;
  if (status && status !== 'all') where.status = status;
  if (period) {
    const [y, m] = period.split('-').map(Number);
    if (y && m) {
      where.salaryPeriod = new Date(Date.UTC(y, m - 1, 1));
    }
  }

  const salaries = await prisma.salaryEntry.findMany({
    where,
    orderBy: [{ salaryPeriod: 'desc' }, { employee: { fullName: 'asc' } }],
    include: {
      employee: {
        select: {
          id: true,
          employeeNumber: true,
          fullName: true,
          isActive: true,
        },
      },
      enterer: { select: { id: true, displayName: true } },
    },
  });

  res.json(salaries);
});

// ---- POST /api/salaries — create or update an entry ----
const UpsertSchema = z.object({
  employeeId: z.string().uuid(),
  salaryPeriod: z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM'),
  daysWorked: z.coerce.number().int().min(0).max(31),
  dailyRate: z.coerce.number().min(0),
  notes: z.string().max(500).optional().nullable(),
});

router.post('/', authorize('salaries:enter'), validate(UpsertSchema), async (req: AuthRequest, res) => {
  const { employeeId, salaryPeriod, daysWorked, dailyRate, notes } = req.body;

  const [y, m] = salaryPeriod.split('-').map(Number);
  const periodDate = new Date(Date.UTC(y, m - 1, 1));

  const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!employee) return res.status(404).json({ error: 'Employee not found' });
  if (!employee.isActive) return res.status(400).json({ error: 'Cannot add salary for inactive employee' });

  const existing = await prisma.salaryEntry.findFirst({
    where: { employeeId, salaryPeriod: periodDate },
  });
  if (existing && existing.status === 'paid') {
    return res.status(409).json({ error: 'Salary for this month is already paid and cannot be edited' });
  }

  let entry;
  if (existing) {
    entry = await prisma.salaryEntry.update({
      where: { id: existing.id },
      data: {
        daysWorked,
        dailyRate: String(dailyRate),
        notes: notes || null,
        enteredBy: req.user!.id,
      },
      include: { employee: true },
    });
  } else {
    entry = await prisma.salaryEntry.create({
      data: {
        employeeId,
        salaryPeriod: periodDate,
        daysWorked,
        dailyRate: String(dailyRate),
        amount: String(daysWorked * dailyRate),
        notes: notes || null,
        enteredBy: req.user!.id,
      },
      include: { employee: true },
    });
  }

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'salary.upserted',
      entityType: 'salary_entry',
      entityId: entry.id,
      details: {
        employeeId,
        salaryPeriod,
        daysWorked,
        dailyRate,
        amount: Number(entry.amount),
      },
    },
  });

  res.status(201).json(entry);
});

// ---- PATCH /api/salaries/:id/status ----
const StatusSchema = z.object({
  status: z.enum(['unpaid', 'paid', 'cancelled']),
});

router.patch('/:id/status', authorize('salaries:enter'), validate(StatusSchema), async (req: AuthRequest, res) => {
  const { status } = req.body;

  const existing = await prisma.salaryEntry.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const entry = await prisma.salaryEntry.update({
    where: { id: req.params.id },
    data: {
      status,
      paidAt: status === 'paid' ? new Date() : null,
    },
    include: { employee: true },
  });

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: `salary.${status}`,
      entityType: 'salary_entry',
      entityId: entry.id,
      details: { previousStatus: existing.status, newStatus: status },
    },
  });

  res.json(entry);
});

// ---- DELETE /api/salaries/:id (only if unpaid) ----
router.delete('/:id', authorize('salaries:enter'), async (req: AuthRequest, res) => {
  const entry = await prisma.salaryEntry.findUnique({ where: { id: req.params.id } });
  if (!entry) return res.status(404).json({ error: 'Not found' });
  if (entry.status === 'paid') {
    return res.status(409).json({ error: 'Cannot delete a paid salary' });
  }

  await prisma.salaryEntry.delete({ where: { id: req.params.id } });

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'salary.deleted',
      entityType: 'salary_entry',
      entityId: entry.id,
    },
  });

  res.json({ ok: true });
});

export default router;
