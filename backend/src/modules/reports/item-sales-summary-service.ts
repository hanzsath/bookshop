import { prisma } from '../../config/database.js';
import { assertMatrixWithinLimits, ITEM_SALES_SUMMARY_MAX_CELLS, ITEM_SALES_SUMMARY_MAX_ROWS, resolveItemSalesSummaryPeriod, type ItemSalesSummaryQuery } from './item-sales-summary-rules.js';
import { buildItemSalesSummaryMatrix } from './item-sales-summary-matrix.js';
import { buildCompletedSaleItemAggregationQuery } from './item-sales-summary-query.js';

interface AggregateRow {
  companyId: string;
  itemId: string;
  quantity: bigint | number;
}

export async function getItemSalesSummary(query: ItemSalesSummaryQuery, companyIds?: string[], now = new Date()) {
  const period = resolveItemSalesSummaryPeriod(query, now);
  const companyWhere = query.companySearch
    ? { name: { contains: query.companySearch, mode: 'insensitive' as const } }
    : {};
  const itemWhere = query.itemSearch
    ? {
        OR: [
          { sku: { contains: query.itemSearch, mode: 'insensitive' as const } },
          { nameEn: { contains: query.itemSearch, mode: 'insensitive' as const } },
          { nameSi: { contains: query.itemSearch, mode: 'insensitive' as const } },
        ],
      }
    : {};

  // Keep inactive dimensions: completed historical sales remain reportable after deactivation.
  const [companies, items] = await Promise.all([
    prisma.company.findMany({
      where: { ...companyWhere, ...(companyIds === undefined ? {} : { id: { in: companyIds } }) },
      select: { id: true, name: true, code: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: ITEM_SALES_SUMMARY_MAX_ROWS + 1,
    }),
    prisma.item.findMany({
      where: itemWhere,
      select: { id: true, sku: true, nameEn: true, nameSi: true },
      orderBy: [{ nameSi: 'asc' }, { nameEn: 'asc' }, { sku: 'asc' }, { id: 'asc' }],
      take: ITEM_SALES_SUMMARY_MAX_ROWS + 1,
    }),
  ]);

  assertMatrixWithinLimits(companies.length, items.length);
  const aggregates = await prisma.$queryRaw<AggregateRow[]>(buildCompletedSaleItemAggregationQuery({
    startInclusive: period.startInclusive,
    endExclusive: period.endExclusive,
    companySearch: query.companySearch,
    itemSearch: query.itemSearch,
    companyIds,
  }));
  if (aggregates.length > ITEM_SALES_SUMMARY_MAX_CELLS) {
    throw Object.assign(new Error('This report exceeds the supported matrix size. Narrow the date range or search for fewer companies or items.'), { status: 413 });
  }

  const matrix = buildItemSalesSummaryMatrix({ companies, items, aggregates, generatedAt: new Date().toISOString() });
  return {
    title: 'Item Sales Summary',
    period: {
      preset: period.preset,
      label: period.label,
      from: period.from,
      to: period.to,
      timezone: 'Asia/Colombo',
    },
    ...matrix,
  };
}

export type ItemSalesSummary = Awaited<ReturnType<typeof getItemSalesSummary>>;
