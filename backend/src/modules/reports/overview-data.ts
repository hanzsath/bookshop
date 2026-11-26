import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { calculateOverviewFinancials, monthStart } from './overview-rules.js';

export type ReportGrouping = 'day' | 'week' | 'month';

type CompanyRow = {
  companyId: string;
  companyName: string;
  companyCode: string;
  salesCount: number;
  itemsRevenue: number;
  packingRevenue: number;
  totalRevenue: number;
};

type SalesAggregate = {
  companyId: string;
  salesCount: number;
  itemsRevenue: number;
  packingRevenue: number;
  totalRevenue: number;
};

type ItemAggregate = {
  itemId: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  quantity: number;
  revenue: number;
  cost: number;
};

type TrendAggregate = {
  period: string;
  salesCount?: number;
  itemsRevenue?: number;
  packingRevenue?: number;
  totalRevenue?: number;
  financialItemsRevenue?: number;
  cogs?: number;
  salaryExpense?: number;
  otherExpenses?: number;
};

export function mergeCompanySales(
  companies: Array<{ id: string; name: string; code: string }>,
  sales: SalesAggregate[],
): CompanyRow[] {
  const salesByCompany = new Map(sales.map((row) => [row.companyId, row]));
  return companies.map((company) => {
    const row = salesByCompany.get(company.id);
    return {
      companyId: company.id,
      companyName: company.name,
      companyCode: company.code,
      salesCount: row?.salesCount ?? 0,
      itemsRevenue: round2(row?.itemsRevenue ?? 0),
      packingRevenue: round2(row?.packingRevenue ?? 0),
      totalRevenue: round2(row?.totalRevenue ?? 0),
    };
  });
}

export function serializeOverviewItems(
  items: ItemAggregate[],
  canViewFinancials: boolean,
) {
  return items.map((item) => ({
    itemId: item.itemId,
    sku: item.sku,
    nameEn: item.nameEn,
    nameSi: item.nameSi,
    quantity: item.quantity,
    ...(canViewFinancials ? { revenue: round2(item.revenue) } : {}),
    ...(canViewFinancials
      ? {
          cost: round2(item.cost),
          profit: round2(item.revenue - item.cost),
        }
      : {}),
  }));
}

export interface OverviewDataOptions {
  fromDate: Date;
  toDate: Date;
  grouping: ReportGrouping;
  accessibleCompanyIds?: string[];
  selectedCompanyId?: string;
  canViewFinancials: boolean;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function companyFilter(companyIds?: string[]): Prisma.Sql {
  if (companyIds === undefined) return Prisma.empty;
  if (companyIds.length === 0) return Prisma.sql`AND FALSE`;
  return Prisma.sql`AND s.company_id IN (${Prisma.join(
    companyIds.map((id) => Prisma.sql`${id}::uuid`),
  )})`;
}

function dateBucket(grouping: ReportGrouping, column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`DATE_TRUNC(${grouping}, ${column})`;
}

function formatBucket(bucket: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`TO_CHAR(${bucket}, 'YYYY-MM-DD')`;
}

function mergeTrendRows(...groups: TrendAggregate[][]): TrendAggregate[] {
  const merged = new Map<string, TrendAggregate>();
  for (const group of groups) {
    for (const row of group) {
      const current = merged.get(row.period) ?? { period: row.period };
      merged.set(row.period, { ...current, ...row });
    }
  }
  return [...merged.values()].sort((a, b) => a.period.localeCompare(b.period));
}

export async function getOverviewData(options: OverviewDataOptions) {
  const {
    fromDate,
    toDate,
    grouping,
    accessibleCompanyIds,
    selectedCompanyId,
    canViewFinancials,
  } = options;
  const scopedCompanyIds = selectedCompanyId
    ? [selectedCompanyId]
    : accessibleCompanyIds;
  const salesFilter = companyFilter(scopedCompanyIds);
  const allCompaniesFilter = companyFilter(accessibleCompanyIds);
  const dateBucketExpr = dateBucket(grouping, Prisma.sql`s.completed_at AT TIME ZONE 'UTC'`);
  const dateBucketText = formatBucket(dateBucketExpr);

  const [companies, companySales, salesTrend, itemAggregates, cogsTrend] =
    await Promise.all([
      prisma.company.findMany({
        where: accessibleCompanyIds
          ? { id: { in: accessibleCompanyIds } }
          : undefined,
        select: { id: true, name: true, code: true },
        orderBy: { name: 'asc' },
      }),
      prisma.$queryRaw<SalesAggregate[]>(Prisma.sql`
        SELECT
          s.company_id::text AS "companyId",
          COUNT(*)::int AS "salesCount",
          COALESCE(SUM(s.subtotal), 0)::float8 AS "itemsRevenue",
          COALESCE(SUM(s.packing_charge), 0)::float8 AS "packingRevenue",
          COALESCE(SUM(s.grand_total), 0)::float8 AS "totalRevenue"
        FROM sales s
        WHERE s.status = 'completed'
          AND s.completed_at >= ${fromDate}
          AND s.completed_at <= ${toDate}
          ${allCompaniesFilter}
        GROUP BY s.company_id
      `),
      prisma.$queryRaw<TrendAggregate[]>(Prisma.sql`
        SELECT
          ${dateBucketText} AS period,
          COUNT(*)::int AS "salesCount",
          COALESCE(SUM(s.subtotal), 0)::float8 AS "itemsRevenue",
          COALESCE(SUM(s.packing_charge), 0)::float8 AS "packingRevenue",
          COALESCE(SUM(s.grand_total), 0)::float8 AS "totalRevenue"
        FROM sales s
        WHERE s.status = 'completed'
          AND s.completed_at >= ${fromDate}
          AND s.completed_at <= ${toDate}
          ${salesFilter}
        GROUP BY 1
        ORDER BY 1
      `),
      prisma.$queryRaw<ItemAggregate[]>(Prisma.sql`
        SELECT
          i.id::text AS "itemId",
          i.sku,
          i.name_en AS "nameEn",
          i.name_si AS "nameSi",
          COALESCE(SUM(si.quantity), 0)::int AS quantity,
          COALESCE(SUM(si.line_total), 0)::float8 AS revenue,
          COALESCE(SUM(si.unit_cost * si.quantity), 0)::float8 AS cost
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN items i ON i.id = si.item_id
        WHERE s.status = 'completed'
          AND s.completed_at >= ${fromDate}
          AND s.completed_at <= ${toDate}
          ${salesFilter}
        GROUP BY i.id, i.sku, i.name_en, i.name_si
        ORDER BY revenue DESC
      `),
      canViewFinancials
        ? prisma.$queryRaw<TrendAggregate[]>(Prisma.sql`
            SELECT
              ${dateBucketText} AS period,
              COALESCE(SUM(si.line_total), 0)::float8 AS "financialItemsRevenue",
              COALESCE(SUM(si.unit_cost * si.quantity), 0)::float8 AS cogs
            FROM sale_items si
            JOIN sales s ON s.id = si.sale_id
            WHERE s.status = 'completed'
              AND s.completed_at >= ${fromDate}
              AND s.completed_at <= ${toDate}
              ${salesFilter}
            GROUP BY 1
          `)
        : Promise.resolve([]),
    ]);

  const companyRows = mergeCompanySales(companies, companySales);
  const selectedCompany = selectedCompanyId
    ? companyRows.find((row) => row.companyId === selectedCompanyId)
    : undefined;
  const scopedCompanies = selectedCompany ? [selectedCompany] : companyRows;
  const totals = scopedCompanies.reduce(
    (result, company) => ({
      salesCount: result.salesCount + company.salesCount,
      itemsRevenue: round2(result.itemsRevenue + company.itemsRevenue),
      packingRevenue: round2(result.packingRevenue + company.packingRevenue),
      totalRevenue: round2(result.totalRevenue + company.totalRevenue),
    }),
    { salesCount: 0, itemsRevenue: 0, packingRevenue: 0, totalRevenue: 0 },
  );
  const itemsSold = itemAggregates.reduce((sum, item) => sum + item.quantity, 0);

  const revenueTrend = salesTrend.map((row) => ({
    ...row,
    itemsRevenue: round2(row.itemsRevenue ?? 0),
    packingRevenue: round2(row.packingRevenue ?? 0),
    totalRevenue: round2(row.totalRevenue ?? 0),
  }));
  const trends = mergeTrendRows(salesTrend, cogsTrend).map((row) => ({
    ...row,
    itemsRevenue: round2(row.itemsRevenue ?? 0),
    packingRevenue: round2(row.packingRevenue ?? 0),
    totalRevenue: round2(row.totalRevenue ?? 0),
    cogs: canViewFinancials ? round2(row.cogs ?? 0) : undefined,
  }));
  const topItems = serializeOverviewItems(itemAggregates, canViewFinancials);

  if (!canViewFinancials) {
    const publicCompanies = companyRows.map(({ itemsRevenue: _itemsRevenue, packingRevenue: _packingRevenue, totalRevenue: _totalRevenue, ...company }) => company);
    const publicRevenueTrend = revenueTrend.map(({ itemsRevenue: _itemsRevenue, packingRevenue: _packingRevenue, totalRevenue: _totalRevenue, ...trend }) => trend);
    return {
      grouping,
      selectedCompanyId: selectedCompanyId ?? null,
      canViewFinancials: false,
      companies: publicCompanies,
      totals: { salesCount: totals.salesCount, itemsSold },
      revenueTrend: publicRevenueTrend,
      topItems,
    };
  }

  const salaryFrom = monthStart(fromDate);
  const [salaryRows, expenseRows] = await Promise.all([
    prisma.$queryRaw<Array<{ amount: number; count: number }>>(Prisma.sql`
      SELECT COALESCE(SUM(amount), 0)::float8 AS amount, COUNT(*)::int AS count
      FROM salary_entries
      WHERE status = 'paid'
        AND salary_period >= ${salaryFrom}::date
        AND salary_period <= ${toDate}::date
    `),
    prisma.$queryRaw<Array<{ amount: number; count: number }>>(Prisma.sql`
      SELECT COALESCE(SUM(amount), 0)::float8 AS amount, COUNT(*)::int AS count
      FROM expenses
      WHERE status = 'recorded'
        AND expense_date >= ${fromDate}::date
        AND expense_date <= ${toDate}::date
    `),
  ]);
  const salaryExpense = round2(salaryRows[0]?.amount ?? 0);
  const salaryEntryCount = salaryRows[0]?.count ?? 0;
  const otherExpenses = round2(expenseRows[0]?.amount ?? 0);
  const expenseEntryCount = expenseRows[0]?.count ?? 0;
  const itemsRevenue = round2(itemAggregates.reduce((sum, item) => sum + item.revenue, 0));
  const cogs = round2(itemAggregates.reduce((sum, item) => sum + item.cost, 0));
  const hasCompanyFilter = selectedCompanyId !== undefined;
  const financialTotals = calculateOverviewFinancials({
    itemsRevenue,
    cogs,
    packingRevenue: totals.packingRevenue,
    salaryExpense,
    otherExpenses,
    companySelected: hasCompanyFilter,
  });
  const operatingProfit = financialTotals.operatingProfit;

  const salaryTrend = await prisma.$queryRaw<TrendAggregate[]>(Prisma.sql`
    SELECT
      ${formatBucket(dateBucket(grouping, Prisma.sql`salary_period::timestamp`))} AS period,
      COALESCE(SUM(amount), 0)::float8 AS "salaryExpense"
    FROM salary_entries
    WHERE status = 'paid'
      AND salary_period >= ${salaryFrom}::date
      AND salary_period <= ${toDate}::date
    GROUP BY 1
  `);
  const expenseTrend = await prisma.$queryRaw<TrendAggregate[]>(Prisma.sql`
    SELECT
      ${formatBucket(dateBucket(grouping, Prisma.sql`expense_date::timestamp`))} AS period,
      COALESCE(SUM(amount), 0)::float8 AS "otherExpenses"
    FROM expenses
    WHERE status = 'recorded'
      AND expense_date >= ${fromDate}::date
      AND expense_date <= ${toDate}::date
    GROUP BY 1
  `);
  const financialTrends = mergeTrendRows(trends, salaryTrend, expenseTrend).map((row) => {
    const operating = (row.financialItemsRevenue ?? row.itemsRevenue ?? 0) - (row.cogs ?? 0)
      + (row.packingRevenue ?? 0)
      - (row.salaryExpense ?? 0)
      - (row.otherExpenses ?? 0);
    return {
      ...row,
      salaryExpense: round2(row.salaryExpense ?? 0),
      otherExpenses: round2(row.otherExpenses ?? 0),
      operatingProfit: hasCompanyFilter ? null : round2(operating),
    };
  });

  return {
    grouping,
    selectedCompanyId: selectedCompanyId ?? null,
    canViewFinancials: true,
    companies: companyRows,
    totals: { ...totals, itemsSold },
    revenueTrend,
    profitTrend: financialTrends,
    topItems,
    financial: {
      ...financialTotals,
      salaryEntryCount,
      expenseEntryCount,
      operatingProfit,
      expensesUnallocated: true,
      operatingProfitUnavailableReason: hasCompanyFilter
        ? 'Salary and other expenses cannot be assigned to an individual company from the available records.'
        : 'Salary and other expenses are not linked to specific companies in the available records.',
    },
  };
}
