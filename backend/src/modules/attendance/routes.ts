import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();

router.use(authenticate);
router.use(authorize('salaries:enter'));

const MonthSchema = z.string().regex(
  /^\d{4}-(0[1-9]|1[0-2])$/,
  'Month must use YYYY-MM format',
);

const StatusSchema = z.enum(['FULL_DAY', 'HALF_DAY', 'ABSENT']);

function getMonthDates(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);

  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 1)),
    end: new Date(Date.UTC(year, monthNumber, 1)),
    daysInMonth: new Date(Date.UTC(year, monthNumber, 0)).getUTCDate(),
  };
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z}`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function summarizeAttendance(
  records: { status: string }[],
  daysInMonth: number,
) {
  const fullDays = records.filter((r) => r.status === 'FULL_DAY').length;
  const halfDays = records.filter((r) => r.status === 'HALF_DAY').length;
  const absentDays = records.filter((r) => r.status === 'ABSENT').length;
  const recordedDays = records.length;

  return {
    fullDays,
    halfDays,
    absentDays,
    recordedDays,
    unrecordedDays: daysInMonth - recordedDays,
  };
}

// ---- GET /api/attendance?month=YYYY-MM ----
router.get('/', async (req, res) => {
  const currentDate = new Date();
  const defaultMonth = [
    currentDate.getUTCFullYear(),
    String(currentDate.getUTCMonth() + 1).padStart(2, '0'),
  ].join('-');

  const monthResult = MonthSchema.safeParse(req.query.month ?? defaultMonth);

  if (!monthResult.success) {
    return res.status(400).json({
      error: 'Invalid month. Expected YYYY-MM.',
    });
  }

  const month = monthResult.data;
  const { start, end, daysInMonth } = getMonthDates(month);

  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    orderBy: { fullName: 'asc' },
    select: {
      id: true,
      employeeNumber: true,
      fullName: true,
      jobTitle: true,
    },
  });

  const employeeIds = employees.map((employee) => employee.id);

  const records = employeeIds.length
    ? await prisma.employeeAttendance.findMany({
        where: {
          employeeId: { in: employeeIds },
          attendanceDate: {
            gte: start,
            lt: end,
          },
        },
        orderBy: [{ attendanceDate: 'asc' }, { employeeId: 'asc' }],
        select: {
          employeeId: true,
          attendanceDate: true,
          status: true,
        },
      })
    : [];

  const recordsByEmployee = new Map<
    string,
    { date: string; status: string }[]
  >();

  for (const record of records) {
    const employeeRecords = recordsByEmployee.get(record.employeeId) ?? [];

    employeeRecords.push({
      date: record.attendanceDate.toISOString().slice(0, 10),
      status: record.status,
    });

    recordsByEmployee.set(record.employeeId, employeeRecords);
  }

  const result = employees.map((employee) => {
    const attendance = recordsByEmployee.get(employee.id) ?? [];

    return {
      ...employee,
      attendance,
      summary: summarizeAttendance(attendance, daysInMonth),
    };
  });

  const monthlyRecords = records.map((record) => ({
    status: record.status,
  }));

  res.json({
    month,
    daysInMonth,
    employees: result,
    summary: summarizeAttendance(monthlyRecords, daysInMonth * employees.length),
  });
});

// ---- PUT /api/attendance/bulk ----
const BulkUpdateSchema = z.object({
  month: MonthSchema,
  entries: z
    .array(
      z.object({
        employeeId: z.string().uuid(),
        date: z.string().refine(isValidCalendarDate, {
          message: 'Invalid calendar date. Expected YYYY-MM-DD.',
        }),
        status: StatusSchema.nullable(),
      }),
    )
    .min(1)
    .max(1000),
}).superRefine((data, ctx) => {
  const seen = new Set<string>();

  for (const entry of data.entries) {
    if (!entry.date.startsWith(`${data.month}-`)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entries'],
        message: `Date ${entry.date} does not belong to ${data.month}.`,
      });
    }

    const key = `${entry.employeeId}:${entry.date}`;

    if (seen.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entries'],
        message: `Duplicate attendance entry for ${entry.employeeId} on ${entry.date}.`,
      });
    }

    seen.add(key);
  }
});

router.put('/bulk', async (req: AuthRequest, res) => {
  const parsed = BulkUpdateSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid attendance data.',
      issues: parsed.error.issues,
    });
  }

  const { month, entries } = parsed.data;
  const userId = req.user!.id;

  const employeeIds = [...new Set(entries.map((entry) => entry.employeeId))];

  const result = await prisma.$transaction(async (tx) => {
    const activeEmployees = await tx.employee.findMany({
      where: {
        id: { in: employeeIds },
        isActive: true,
      },
      select: { id: true },
    });

    const activeEmployeeIds = new Set(
      activeEmployees.map((employee) => employee.id),
    );

    const invalidEmployeeIds = employeeIds.filter(
      (id) => !activeEmployeeIds.has(id),
    );

    if (invalidEmployeeIds.length > 0) {
      return {
        invalidEmployees: invalidEmployeeIds,
      };
    }

    let saved = 0;
    let cleared = 0;

    const statusCounts = {
      FULL_DAY: 0,
      HALF_DAY: 0,
      ABSENT: 0,
    };

    for (const entry of entries) {
      const attendanceDate = new Date(`${entry.date}T00:00:00.000Z`);

      if (entry.status === null) {
        const deleted = await tx.employeeAttendance.deleteMany({
          where: {
            employeeId: entry.employeeId,
            attendanceDate,
          },
        });

        cleared += deleted.count;
        continue;
      }

      await tx.employeeAttendance.upsert({
        where: {
          employeeId_attendanceDate: {
            employeeId: entry.employeeId,
            attendanceDate,
          },
        },
        create: {
          employeeId: entry.employeeId,
          attendanceDate,
          status: entry.status,
          markedBy: userId,
        },
        update: {
          status: entry.status,
          markedBy: userId,
        },
      });

      saved++;
      statusCounts[entry.status]++;
    }

    await tx.auditLog.create({
      data: {
        userId,
        action: 'attendance.bulk_updated',
        entityType: 'attendance',
        details: {
          month,
          entriesSubmitted: entries.length,
          saved,
          cleared,
          statusCounts,
        },
      },
    });

    return {
      saved,
      cleared,
      statusCounts,
    };
  });

  if ('invalidEmployees' in result) {
    return res.status(400).json({
      error: 'Attendance can only be updated for active employees.',
      employeeIds: result.invalidEmployees,
    });
  }

  res.json({
    ok: true,
    month,
    ...result,
  });
});

export default router;
