import { z } from 'zod';

export const EXPORT_COLUMNS = [
  'saleNumber',
  'completedAt',
  'studentNumber',
  'studentBarcode',
  'sku',
  'itemNameEn',
  'itemNameSi',
  'quantity',
  'unitPrice',
  'lineTotal',
  'packingCharge',
  'subtotal',
  'grandTotal',
] as const;

export const FINANCIAL_EXPORT_COLUMNS = [
  'unitPrice',
  'lineTotal',
  'packingCharge',
  'subtotal',
  'grandTotal',
] as const;

export type ExportColumn = (typeof EXPORT_COLUMNS)[number];
export type ExportCell = string | number | Date | null;
export type ExportRow = Partial<Record<ExportColumn, ExportCell>>;

const DateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, 'Invalid date');

const SelectionSchema = z.object({
  companyId: z.string().uuid(),
  from: DateSchema,
  to: DateSchema,
  selectedItemIds: z.array(z.string().uuid()).min(1).max(5000)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Selected item IDs must be unique',
    }),
  columns: z.array(z.enum(EXPORT_COLUMNS)).min(1).max(EXPORT_COLUMNS.length),
});

export const DownloadSchema = SelectionSchema.refine(
  (value) => value.from <= value.to,
  {
    message: 'End date must be on or after start date',
    path: ['to'],
  },
);

export const PreviewSchema = SelectionSchema.extend({
  offset: z.number().int().min(0).max(1_000_000).default(0),
}).refine((value) => value.from <= value.to, {
  message: 'End date must be on or after start date',
  path: ['to'],
});

export type DownloadInput = z.infer<typeof DownloadSchema>;
export type PreviewInput = z.infer<typeof PreviewSchema>;

export interface ExportRowSource {
  saleNumber: string;
  completedAt: Date | null;
  studentNumber: string;
  studentBarcode: string | null;
  sku: string;
  itemNameEn: string;
  itemNameSi: string;
  quantity: number;
  unitPrice?: number;
  lineTotal?: number;
  packingCharge?: number;
  subtotal?: number;
  grandTotal?: number;
}

export function selectExportColumns(
  columns: ExportColumn[],
  canViewFinance: boolean,
): ExportColumn[] {
  const uniqueColumns = [...new Set(columns)];
  const hasFinancialColumn = uniqueColumns.some((column) =>
    (FINANCIAL_EXPORT_COLUMNS as readonly string[]).includes(column),
  );

  if (!canViewFinance && hasFinancialColumn) {
    throw Object.assign(new Error('Financial permission is required for these columns'), {
      status: 403,
    });
  }

  return uniqueColumns;
}

export function createExportRow(
  source: ExportRowSource,
  columns: ExportColumn[],
  firstLineOfSale: boolean,
): ExportRow {
  const row: ExportRow = {};

  for (const column of columns) {
    switch (column) {
      case 'saleNumber':
        row[column] = firstLineOfSale ? source.saleNumber : null;
        break;
      case 'completedAt':
        row[column] = firstLineOfSale ? source.completedAt : null;
        break;
      case 'studentNumber':
        row[column] = firstLineOfSale ? source.studentNumber : null;
        break;
      case 'studentBarcode':
        row[column] = firstLineOfSale ? source.studentBarcode : null;
        break;
      case 'sku':
        row[column] = source.sku;
        break;
      case 'itemNameEn':
        row[column] = source.itemNameEn;
        break;
      case 'itemNameSi':
        row[column] = source.itemNameSi;
        break;
      case 'quantity':
        row[column] = source.quantity;
        break;
      case 'unitPrice':
        row[column] = source.unitPrice ?? null;
        break;
      case 'lineTotal':
        row[column] = source.lineTotal ?? null;
        break;
      case 'packingCharge':
        row[column] = firstLineOfSale ? source.packingCharge ?? null : null;
        break;
      case 'subtotal':
        row[column] = firstLineOfSale ? source.subtotal ?? null : null;
        break;
      case 'grandTotal':
        row[column] = firstLineOfSale ? source.grandTotal ?? null : null;
        break;
    }
  }

  return row;
}
