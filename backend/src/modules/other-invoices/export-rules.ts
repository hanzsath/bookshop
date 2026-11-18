import { z } from 'zod';
import { Prisma } from '@prisma/client';

const InvoiceDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year
      && parsed.getUTCMonth() === month - 1
      && parsed.getUTCDate() === day;
  }, 'Invalid calendar date');

export const OtherInvoiceBulkExcelQuerySchema = z.object({
  from: InvoiceDateSchema,
  to: InvoiceDateSchema,
  status: z.enum(['all', 'completed', 'void']).default('all'),
  includeVoided: z.enum(['true', 'false']).default('false')
    .transform((value) => value === 'true'),
}).strict().superRefine((input, context) => {
  if (input.from > input.to) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['to'],
      message: 'End date must be on or after start date',
    });
    return;
  }

  const from = new Date(`${input.from}T00:00:00.000Z`).getTime();
  const to = new Date(`${input.to}T00:00:00.000Z`).getTime();
  const inclusiveDays = (to - from) / 86_400_000 + 1;
  if (inclusiveDays > OTHER_INVOICE_BULK_MAX_DAYS) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['to'],
      message: 'Date range cannot exceed 366 days',
    });
  }

  if (input.status === 'void' && !input.includeVoided) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['includeVoided'],
      message: 'Enable voided invoices to export void status',
    });
  }
  if (input.status === 'completed' && input.includeVoided) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['includeVoided'],
      message: 'Voided invoices cannot be included with completed-only status',
    });
  }
});

export type OtherInvoiceBulkExcelQuery = z.infer<typeof OtherInvoiceBulkExcelQuerySchema>;

export function buildOtherInvoiceBulkWhere(
  input: OtherInvoiceBulkExcelQuery,
): Prisma.OtherInvoiceWhereInput {
  const endExclusive = new Date(`${input.to}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const status: Prisma.StringFilter | string = input.status === 'all'
    ? input.includeVoided ? { in: ['completed', 'void'] } : 'completed'
    : input.status;

  return {
    invoiceDate: {
      gte: new Date(`${input.from}T00:00:00.000Z`),
      lt: endExclusive,
    },
    status,
  };
}

export const OTHER_INVOICE_BULK_MAX_DAYS = 366;
export const OTHER_INVOICE_BULK_MAX_INVOICES = 5_000;
export const OTHER_INVOICE_BULK_MAX_LINES = 50_000;
export const OTHER_INVOICE_BULK_PAGE_SIZE = 250;

export function assertOtherInvoiceBulkResultWithinLimits(invoiceCount: number, lineCount: number): void {
  if (invoiceCount > OTHER_INVOICE_BULK_MAX_INVOICES) {
    throw Object.assign(
      new Error(`Report exceeds ${OTHER_INVOICE_BULK_MAX_INVOICES} invoices. Narrow the date range or status filter.`),
      { status: 413 },
    );
  }
  if (lineCount > OTHER_INVOICE_BULK_MAX_LINES) {
    throw Object.assign(
      new Error(`Report exceeds ${OTHER_INVOICE_BULK_MAX_LINES} invoice lines. Narrow the date range or status filter.`),
      { status: 413 },
    );
  }
}

export function safeOtherInvoiceBulkFilename(
  input: Pick<OtherInvoiceBulkExcelQuery, 'from' | 'to' | 'status' | 'includeVoided'>,
): string {
  const voidSuffix = input.includeVoided ? 'with-voids' : 'completed-only';
  return `other-invoices_${input.from}_to_${input.to}_${input.status}_${voidSuffix}.xlsx`;
}

export function otherInvoiceBulkDownloadHeaders(filename: string) {
  return {
    cacheControl: 'no-store',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    contentDisposition: `attachment; filename="${filename}"`,
  } as const;
}

export const OtherInvoicePdfExportQuerySchema = z.object({
  template: z.enum(['classic', 'compact']).optional(),
  marketPrice: z.enum(['true', 'false']).default('false'),
});

export const OtherInvoiceExcelExportQuerySchema = z.object({
  marketPrice: z.enum(['true', 'false']).default('false'),
});
