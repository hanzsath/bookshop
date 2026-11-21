import { Prisma } from '@prisma/client';
import { ITEM_SALES_SUMMARY_MAX_CELLS } from './item-sales-summary-rules.js';

export function buildCompletedSaleItemAggregationQuery(input: {
  startInclusive: Date | null;
  endExclusive: Date | null;
  companySearch: string;
  itemSearch: string;
  companyIds?: string[];
}) {
  const companyScope = input.companyIds === undefined
    ? Prisma.empty
    : input.companyIds.length
      ? Prisma.sql`AND s.company_id IN (${Prisma.join(input.companyIds.map((id) => Prisma.sql`${id}::uuid`))})`
      : Prisma.sql`AND FALSE`;
  return Prisma.sql`
    SELECT s.company_id AS "companyId", si.item_id AS "itemId",
           SUM(si.quantity)::bigint AS quantity
    FROM sales s
    INNER JOIN sale_items si ON si.sale_id = s.id
    INNER JOIN companies c ON c.id = s.company_id
    INNER JOIN items i ON i.id = si.item_id
    WHERE s.status = 'completed'
      AND s.completed_at IS NOT NULL
      AND (${input.startInclusive}::timestamptz IS NULL OR s.completed_at >= ${input.startInclusive})
      AND (${input.endExclusive}::timestamptz IS NULL OR s.completed_at < ${input.endExclusive})
      AND (${input.companySearch}::text = '' OR c.name ILIKE '%' || ${input.companySearch} || '%')
      AND (${input.itemSearch}::text = '' OR i.sku ILIKE '%' || ${input.itemSearch} || '%'
        OR i.name_en ILIKE '%' || ${input.itemSearch} || '%'
        OR i.name_si ILIKE '%' || ${input.itemSearch} || '%')
      ${companyScope}
    GROUP BY s.company_id, si.item_id
    LIMIT ${ITEM_SALES_SUMMARY_MAX_CELLS + 1}
  `;
}
