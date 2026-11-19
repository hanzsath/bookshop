import { z } from 'zod';

export const SaleStudentSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('existing'),
    studentId: z.string().uuid(),
  }),
  z.object({
    mode: z.literal('new'),
    studentNumber: z.string().trim().min(1).max(50),
    barcode: z.string().trim().min(1).max(100),
    fullName: z.string().trim().max(200).optional().default(''),
    phone: z.string().max(30).optional().nullable(),
    email: z.string().email().optional().nullable().or(z.literal('')),
    address: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  }),
]);
