import { z } from 'zod';

export function normalizeNic(value: string | null | undefined): string | null {
  const normalized = value?.trim().toUpperCase() ?? '';
  return normalized || null;
}

export function isValidSriLankanNic(value: string): boolean {
  return /^\d{9}[VX]$/.test(value) || /^\d{12}$/.test(value);
}

export const OptionalNicSchema = z
  .string()
  .trim()
  .max(12)
  .optional()
  .nullable()
  .or(z.literal(''))
  .refine((value) => !value?.trim() || isValidSriLankanNic(value.trim().toUpperCase()), {
    message: 'Enter a valid NIC (9 digits plus V/X, or 12 digits).',
  });

const DateJoinedSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
});

export const EmployeeCreateSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(40),
  fullName: z.string().trim().min(1).max(200),
  nic: OptionalNicSchema,
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().max(254).optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  jobTitle: z.string().max(100).optional().nullable(),
  dateJoined: DateJoinedSchema.optional().nullable(),
});

export const EmployeeUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(200).optional(),
  nic: OptionalNicSchema,
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().max(254).optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  jobTitle: z.string().max(100).optional().nullable(),
  dateJoined: DateJoinedSchema.optional().nullable(),
  isActive: z.boolean().optional(),
});
