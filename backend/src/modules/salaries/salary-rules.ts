import { z } from 'zod';

export const SalaryMonthSchema = z.string().regex(
  /^\d{4}-(0[1-9]|1[0-2])$/,
  'Expected YYYY-MM',
);

export const SalaryStatusSchema = z.enum(['unpaid', 'paid', 'cancelled']);

const MoneySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value))
  .refine((value) => /^\d{1,10}(?:\.\d{1,2})?$/.test(value), {
    message: 'Enter a non-negative amount with up to two decimal places.',
  })
  .transform(Number)
  .refine((value) => Number.isFinite(value) && value <= 9999999999.99);

export const SalaryUpsertSchema = z.object({
  employeeId: z.string().uuid(),
  salaryPeriod: SalaryMonthSchema,
  fullDays: z.coerce.number().int().min(0).max(31),
  halfDays: z.coerce.number().int().min(0).max(31),
  garmentDays: z.coerce.number().int().min(0).max(31),
  fullDayRate: MoneySchema,
  halfDayRate: MoneySchema,
  garmentDayRate: MoneySchema,
  bonus: MoneySchema,
  notes: z.string().max(500).optional().nullable(),
}).refine(
  (data) => data.fullDays + data.halfDays + data.garmentDays <= 31,
  {
    message: 'Full, half, and garment days cannot exceed 31 combined.',
    path: ['garmentDays'],
  },
);

export interface AttendanceCounts {
  fullDays: number;
  halfDays: number;
  garmentDays: number;
  absentDays: number;
}

export function summarizeAttendance(records: { status: string }[]): AttendanceCounts {
  return records.reduce<AttendanceCounts>(
    (summary, record) => {
      if (record.status === 'FULL_DAY') summary.fullDays++;
      else if (record.status === 'HALF_DAY') summary.halfDays++;
      else if (record.status === 'GARMENT_DAY') summary.garmentDays++;
      else if (record.status === 'ABSENT') summary.absentDays++;
      return summary;
    },
    { fullDays: 0, halfDays: 0, garmentDays: 0, absentDays: 0 },
  );
}

export function calculateSalaryCents(input: {
  fullDays: number;
  halfDays: number;
  garmentDays: number;
  fullDayRate: number;
  halfDayRate: number;
  garmentDayRate: number;
  bonus: number;
}): number {
  const toCents = (amount: number) => Math.round(amount * 100);
  return (
    input.fullDays * toCents(input.fullDayRate) +
    input.halfDays * toCents(input.halfDayRate) +
    input.garmentDays * toCents(input.garmentDayRate) +
    toCents(input.bonus)
  );
}
