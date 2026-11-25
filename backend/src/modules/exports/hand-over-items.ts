import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { compareStudentNumbers } from '../sales/sale-record-order.js';

export const HAND_OVER_MAX_ITEMS = 250;
export const HAND_OVER_MAX_STUDENTS = 20_000;
export const HAND_OVER_MAX_SALES = 200_000;
export const HAND_OVER_MAX_CELLS = 500_000;
export const HAND_OVER_PREVIEW_ROWS = 50;

const handOverSkuCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export const HandOverInputSchema = z.object({
  companyId: z.string().uuid(),
  selectedItemIds: z.array(z.string().uuid()).min(1).max(HAND_OVER_MAX_ITEMS)
    .refine((ids) => new Set(ids).size === ids.length, 'Selected items must be unique'),
  language: z.enum(['en', 'si']),
}).strict();

export type HandOverInput = z.infer<typeof HandOverInputSchema>;
export type HandOverItem = { id: string; nameEn: string; nameSi: string | null; sku: string };
export type HandOverStudentSource = {
  id: string;
  studentNumber: string;
  barcode: string | null;
  amountWithPacking: number;
};
export type HandOverQuantitySource = {
  studentId: string;
  itemId: string;
  quantity: number | bigint;
};
export type HandOverRow = {
  id: string;
  studentNumber: string;
  barcode: string | null;
  amountWithPacking: number;
  quantities: Record<string, number>;
};
export type HandOverReport = {
  items: HandOverItem[];
  rows: HandOverRow[];
  totals: { studentCount: number; quantities: Record<string, number> };
};

type SortableHandOverItem = { id: string; sku?: string | null; nameEn?: string | null };

/** Natural SKU order, with empty values last and stable textual/name/ID tie-breakers. */
export function compareHandOverItemSku(left: SortableHandOverItem, right: SortableHandOverItem): number {
  const leftSku = left.sku?.trim() ?? '';
  const rightSku = right.sku?.trim() ?? '';
  if (!leftSku && rightSku) return 1;
  if (leftSku && !rightSku) return -1;
  const naturalOrder = handOverSkuCollator.compare(leftSku, rightSku);
  if (naturalOrder !== 0) return naturalOrder;
  const exactOrder = leftSku < rightSku ? -1 : leftSku > rightSku ? 1 : 0;
  if (exactOrder !== 0) return exactOrder;
  const nameOrder = (left.nameEn ?? '').localeCompare(right.nameEn ?? '');
  return nameOrder || left.id.localeCompare(right.id);
}

export function sortHandOverItemsBySku<T extends SortableHandOverItem>(items: readonly T[]): T[] {
  return [...items].sort(compareHandOverItemSku);
}

export function handOverItemLabel(item: Pick<HandOverItem, 'nameEn' | 'nameSi'>, language: 'en' | 'si'): string {
  const english = item.nameEn.trim();
  return language === 'si' ? item.nameSi?.trim() || english : english;
}

export function assertHandOverSize(studentCount: number, itemCount: number): void {
  if (studentCount > HAND_OVER_MAX_STUDENTS) {
    throw Object.assign(new Error(`This report exceeds the supported limit of ${HAND_OVER_MAX_STUDENTS.toLocaleString()} students.`), { status: 413 });
  }
  if (studentCount * (itemCount + 3) > HAND_OVER_MAX_CELLS) {
    throw Object.assign(new Error('This report is too large to preview or export safely. Select fewer items or contact an administrator.'), { status: 413 });
  }
}

export function assertHandOverFinancialAccess(canViewFinance: boolean): void {
  if (!canViewFinance) {
    throw Object.assign(new Error('Finance permission is required because this report includes saved amounts with packing.'), { status: 403 });
  }
}

export function handOverStudentQuery(companyId: string) {
  return Prisma.sql`
    SELECT st.id,
           st.student_number AS "studentNumber",
           st.barcode,
           COALESCE(SUM(s.grand_total), 0)::text AS "amountWithPacking"
    FROM sales s
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.company_id = ${companyId}::uuid
      AND st.company_id = ${companyId}::uuid
      AND s.status = 'completed'
    GROUP BY st.id, st.student_number, st.barcode
    ORDER BY
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN 0 ELSE 1 END ASC,
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN st.student_number::numeric END ASC NULLS LAST,
      st.student_number COLLATE "C" ASC,
      st.id ASC
    LIMIT ${HAND_OVER_MAX_STUDENTS + 1}
  `;
}

export function handOverSalesCountQuery(companyId: string) {
  return Prisma.sql`
    SELECT COUNT(*)::int AS count
    FROM (
      SELECT s.id
      FROM sales s
      WHERE s.company_id = ${companyId}::uuid
        AND s.status = 'completed'
      LIMIT ${HAND_OVER_MAX_SALES + 1}
    ) AS bounded_sales
  `;
}

export function handOverQuantityQuery(companyId: string, selectedItemIds: string[]) {
  return Prisma.sql`
    SELECT s.student_id AS "studentId",
           si.item_id AS "itemId",
           SUM(si.quantity)::bigint AS quantity
    FROM sales s
    INNER JOIN sale_items si ON si.sale_id = s.id
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.company_id = ${companyId}::uuid
      AND st.company_id = ${companyId}::uuid
      AND s.status = 'completed'
      AND si.item_id IN (${Prisma.join(selectedItemIds.map((id) => Prisma.sql`${id}::uuid`))})
    GROUP BY s.student_id, si.item_id
  `;
}

export function buildHandOverReport(input: {
  students: HandOverStudentSource[];
  items: HandOverItem[];
  quantities: HandOverQuantitySource[];
}): HandOverReport {
  const quantityByStudent = new Map<string, Map<string, number>>();
  for (const aggregate of input.quantities) {
    const quantities = quantityByStudent.get(aggregate.studentId) ?? new Map<string, number>();
    quantities.set(aggregate.itemId, (quantities.get(aggregate.itemId) ?? 0) + Number(aggregate.quantity));
    quantityByStudent.set(aggregate.studentId, quantities);
  }
  const items = sortHandOverItemsBySku(input.items);
  const itemIds = items.map(({ id }) => id);
  const rows = [...input.students]
    .sort((left, right) => compareStudentNumbers(left.studentNumber, right.studentNumber) || left.id.localeCompare(right.id))
    .map((student) => {
      const quantities = quantityByStudent.get(student.id);
      return {
        id: student.id,
        studentNumber: student.studentNumber,
        barcode: student.barcode,
        amountWithPacking: student.amountWithPacking,
        quantities: Object.fromEntries(itemIds.map((itemId) => [itemId, quantities?.get(itemId) ?? 0])),
      };
    });
  const totals = Object.fromEntries(itemIds.map((itemId) => [
    itemId,
    rows.reduce((sum, row) => sum + row.quantities[itemId], 0),
  ]));
  return { items, rows, totals: { studentCount: rows.length, quantities: totals } };
}

export function handOverTotalRow(report: HandOverReport): Array<string | number | null> {
  return [
    'TOTAL',
    `${report.totals.studentCount} Students`,
    null,
    ...report.items.map(({ id }) => report.totals.quantities[id] ?? 0),
  ];
}

export function handOverFilename(companyName: string, generatedAt: Date): string {
  const safeCompany = companyName.normalize('NFKC')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'Company';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(generatedAt);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `Hand_Over_Items_${safeCompany}_${fields.year}-${fields.month}-${fields.day}.xlsx`;
}
