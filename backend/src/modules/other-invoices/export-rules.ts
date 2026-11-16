import { z } from 'zod';

export const OtherInvoicePdfExportQuerySchema = z.object({
  template: z.enum(['classic', 'compact']).optional(),
  marketPrice: z.enum(['true', 'false']).default('false'),
});

export const OtherInvoiceExcelExportQuerySchema = z.object({
  marketPrice: z.enum(['true', 'false']).default('false'),
});
