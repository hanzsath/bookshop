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
  const selectedCompanyIds = query.companyIds === undefined
    ? companyIds
    : companyIds === undefined
      ? query.companyIds
      : query.companyIds.filter((id) => companyIds.includes(id));
  const itemWhere = query.itemSearch
    ? {
        OR: [
          { sku: { contains: query.itemSearch, mode: 'insensitive' as const } },
          { nameEn: { contains: query.itemSearch, mode: 'insensitive' as const } },
        ],
      }
    : {};

  // Keep inactive dimensions: completed historical sales remain reportable after deactivation.
  const [companies, items] = await Promise.all([
    prisma.company.findMany({
      where: { ...(selectedCompanyIds === undefined ? {} : { id: { in: selectedCompanyIds } }) },
      select: { id: true, name: true, code: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: ITEM_SALES_SUMMARY_MAX_ROWS + 1,
    }),
    prisma.item.findMany({
      where: itemWhere,
      select: { id: true, sku: true, nameEn: true },
      orderBy: [{ sku: 'asc' }, { id: 'asc' }],
      take: ITEM_SALES_SUMMARY_MAX_ROWS + 1,
    }),
  ]);

  assertMatrixWithinLimits(companies.length, items.length);
  const aggregates = await prisma.$queryRaw<AggregateRow[]>(buildCompletedSaleItemAggregationQuery({
    startInclusive: period.startInclusive,
    endExclusive: period.endExclusive,
    itemSearch: query.itemSearch,
    companyIds: selectedCompanyIds,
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
