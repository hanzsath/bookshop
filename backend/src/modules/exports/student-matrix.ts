import { Prisma } from '@prisma/client';
import { z } from 'zod';

const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Invalid date');

const StudentMatrixBaseSchema = z.object({
  companyId: z.string().uuid(),
  from: DateSchema,
  to: DateSchema,
  selectedItemIds: z.array(z.string().uuid()).min(1).max(5000)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Selected item IDs must be unique',
    }),
});

export const StudentMatrixSelectionSchema = StudentMatrixBaseSchema.refine((value) => value.from <= value.to, {
  message: 'End date must be on or after start date',
  path: ['to'],
});

export const StudentMatrixPreviewSchema = StudentMatrixBaseSchema.extend({
  offset: z.number().int().min(0).max(1_000_000).default(0),
}).refine((value) => value.from <= value.to, {
  message: 'End date must be on or after start date',
  path: ['to'],
});

export type StudentMatrixInput = z.infer<typeof StudentMatrixSelectionSchema>;
export type StudentMatrixItem = { id: string; nameEn: string; nameSi: string | null };
export type StudentMatrixSale = {
  id: string;
  studentNumber: string | null;
  studentBarcode: string | null;
  saleNumber: string;
  saleDate: Date | null;
  totalPrice: number;
  items: Array<{ itemId: string; quantity: number }>;
};

export const STUDENT_MATRIX_PAGE_SIZE = 500;
export const STUDENT_MATRIX_PREVIEW_SIZE = 20;
export const STUDENT_MATRIX_MAX_ITEMS = 250;
export const STUDENT_MATRIX_MAX_SALES = 200_000;
export const STUDENT_MATRIX_ZERO_STYLE = {
  fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF1F5F9' } },
  font: { color: { argb: 'FF64748B' } },
  border: {
    top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
  },
};

export function studentMatrixItemLabel(item: StudentMatrixItem): string {
  const english = item.nameEn.trim();
  const sinhala = item.nameSi?.trim();
  return sinhala ? `${english} (${sinhala} / ${english})` : english;
}

export function studentMatrixHeaders(items: StudentMatrixItem[]): string[] {
  return [
    'Student Number',
    'Student Barcode',
    ...items.map(studentMatrixItemLabel),
    'Total Price',
    'Sale Number',
    'Sale Date',
  ];
}

function numericValue(value: string | null | undefined): bigint | null {
  return value != null && /^[0-9]+$/.test(value) ? BigInt(value) : null;
}

export function compareStudentNumberValues(
  left: string | null | undefined,
  right: string | null | undefined,
): number {
  const leftNumeric = numericValue(left);
  const rightNumeric = numericValue(right);
  if (leftNumeric !== null && rightNumeric !== null) {
    return leftNumeric < rightNumeric ? -1 : leftNumeric > rightNumeric ? 1 : 0;
  }
  if (leftNumeric !== null) return -1;
  if (rightNumeric !== null) return 1;
  if (left == null) return right == null ? 0 : 1;
  if (right == null) return -1;
  return left < right ? -1 : left > right ? 1 : 0;
}

export function sortStudentMatrixSales<T extends StudentMatrixSale>(sales: T[]): T[] {
  return [...sales].sort((left, right) => {
    const studentOrder = compareStudentNumberValues(left.studentNumber, right.studentNumber);
    if (studentOrder !== 0) return studentOrder;
    const leftTime = left.saleDate?.getTime() ?? Number.POSITIVE_INFINITY;
    const rightTime = right.saleDate?.getTime() ?? Number.POSITIVE_INFINITY;
    if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
}

export function createStudentMatrixQuantities(
  saleItems: StudentMatrixSale['items'],
  itemIds: string[],
): number[] {
  const totals = new Map<string, number>();
  for (const line of saleItems) {
    totals.set(line.itemId, (totals.get(line.itemId) ?? 0) + line.quantity);
  }
  return itemIds.map((itemId) => totals.get(itemId) ?? 0);
}

export function studentMatrixDateCell(date: Date | null): Date | null {
  if (!date) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}

export function studentMatrixRowValues(
  sale: StudentMatrixSale,
  itemIds: string[],
): Array<string | number | Date | null> {
  return [
    sale.studentNumber ?? '',
    sale.studentBarcode,
    ...createStudentMatrixQuantities(sale.items, itemIds),
    sale.totalPrice,
    sale.saleNumber,
    studentMatrixDateCell(sale.saleDate),
  ];
}

export function applyStudentMatrixQuantityStyle(
  cell: { fill: unknown; font: unknown; border: unknown },
  quantity: number,
): void {
  if (quantity !== 0) return;
  cell.fill = STUDENT_MATRIX_ZERO_STYLE.fill;
  cell.font = STUDENT_MATRIX_ZERO_STYLE.font;
  cell.border = STUDENT_MATRIX_ZERO_STYLE.border;
}

export function studentMatrixSaleWhere(input: StudentMatrixInput): Prisma.SaleWhereInput {
  const { fromDate, toDate } = matrixDateRange(input.from, input.to);
  return {
    companyId: input.companyId,
    status: 'completed',
    completedAt: { gte: fromDate, lte: toDate },
    items: { some: { itemId: { in: input.selectedItemIds } } },
  };
}

export function assertStudentMatrixFinancialAccess(canViewFinance: boolean): void {
  if (!canViewFinance) {
    throw Object.assign(new Error('Finance permission is required for the Student-Wise Item Matrix'), {
      status: 403,
    });
  }
}

export function matrixDateRange(from: string, to: string) {
  return {
    fromDate: new Date(`${from}T00:00:00.000Z`),
    toDate: new Date(`${to}T23:59:59.999Z`),
  };
}

function selectedItemSql(itemIds: string[]) {
  return Prisma.join(itemIds.map((id) => Prisma.sql`${id}::uuid`));
}

export function studentMatrixItemIdsQuery(input: StudentMatrixInput): Prisma.Sql {
  const { fromDate, toDate } = matrixDateRange(input.from, input.to);
  return Prisma.sql`
    SELECT DISTINCT si.item_id AS "itemId"
    FROM sale_items si
    INNER JOIN sales s ON s.id = si.sale_id
    WHERE s.company_id = ${input.companyId}::uuid
      AND s.status = 'completed'
      AND s.completed_at >= ${fromDate}
      AND s.completed_at <= ${toDate}
      AND si.item_id IN (${selectedItemSql(input.selectedItemIds)})
    ORDER BY si.item_id ASC
    LIMIT ${STUDENT_MATRIX_MAX_ITEMS + 1}
  `;
}

export function studentMatrixSaleIdsQuery(
  input: StudentMatrixInput,
  limit: number,
  offset: number,
): Prisma.Sql {
  const { fromDate, toDate } = matrixDateRange(input.from, input.to);
  return Prisma.sql`
    SELECT s.id
    FROM sales s
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.company_id = ${input.companyId}::uuid
      AND s.status = 'completed'
      AND s.completed_at >= ${fromDate}
      AND s.completed_at <= ${toDate}
      AND EXISTS (
        SELECT 1 FROM sale_items si
        WHERE si.sale_id = s.id
          AND si.item_id IN (${selectedItemSql(input.selectedItemIds)})
      )
    ORDER BY
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN 0
           WHEN st.student_number IS NULL THEN 2 ELSE 1 END ASC,
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN st.student_number::numeric END ASC NULLS LAST,
      CASE WHEN st.student_number !~ '^[0-9]+$' THEN st.student_number END COLLATE "C" ASC NULLS LAST,
      s.completed_at ASC NULLS LAST,
      s.id ASC
    LIMIT ${limit} OFFSET ${offset}
  `;
}
