import { prisma } from '../../config/database.js';

export interface SalesByCompanyRow {
  companyId: string;
  companyName: string;
  companyCode: string;
  salesCount: number;
  itemsRevenue: number;
  packingRevenue: number;
  totalRevenue: number;
  avgSaleValue: number;
}

export interface SalesByCompanyData {
  rows: SalesByCompanyRow[];
  totals: {
    salesCount: number;
    itemsRevenue: number;
    packingRevenue: number;
    totalRevenue: number;
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface CompanySalesAggregate {
  salesCount: number;
  itemsRevenue: number;
  packingRevenue: number;
  totalRevenue: number;
  avgSaleValue: number;
}

export function summarizeCompanySales(
  sales: Array<{ grandTotal: unknown; packingCharge: unknown; subtotal: unknown }>,
): CompanySalesAggregate {
  let itemsRevenue = 0;
  let packingRevenue = 0;
  let totalRevenue = 0;

  for (const sale of sales) {
    itemsRevenue += Number(sale.subtotal);
    packingRevenue += Number(sale.packingCharge);
    totalRevenue += Number(sale.grandTotal);
  }

  return {
    salesCount: sales.length,
    itemsRevenue: round2(itemsRevenue),
    packingRevenue: round2(packingRevenue),
    totalRevenue: round2(totalRevenue),
    avgSaleValue: sales.length > 0 ? round2(totalRevenue / sales.length) : 0,
  };
}

export async function getSalesByCompanyData(
  fromDate: Date,
  toDate: Date,
  companyIds?: string[]
): Promise<SalesByCompanyData> {
  const companies = await prisma.company.findMany({
    where: companyIds ? { id: { in: companyIds } } : undefined,
    orderBy: { name: 'asc' },
    include: {
      sales: {
        where: {
          status: 'completed',
          completedAt: { gte: fromDate, lte: toDate },
        },
        select: {
          grandTotal: true,
          packingCharge: true,
          subtotal: true,
        },
      },
    },
  });

  const rows = companies.map((company) => {
    const sales = summarizeCompanySales(company.sales);

    return {
      companyId: company.id,
      companyName: company.name,
      companyCode: company.code,
      ...sales,
    };
  });

  const totals = rows.reduce(
    (acc, row) => ({
      salesCount: acc.salesCount + row.salesCount,
      itemsRevenue: round2(acc.itemsRevenue + row.itemsRevenue),
      packingRevenue: round2(acc.packingRevenue + row.packingRevenue),
      totalRevenue: round2(acc.totalRevenue + row.totalRevenue),
    }),
    { salesCount: 0, itemsRevenue: 0, packingRevenue: 0, totalRevenue: 0 }
  );

  return { rows, totals };
}
