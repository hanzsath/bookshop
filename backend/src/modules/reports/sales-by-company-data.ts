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
          id: true,
          grandTotal: true,
          packingCharge: true,
          subtotal: true,
        },
      },
    },
  });

  const rows = companies.map((company) => {
    const count = company.sales.length;
    const revenue = company.sales.reduce(
      (sum, sale) => sum + Number(sale.grandTotal), 0
    );
    const packing = company.sales.reduce(
      (sum, sale) => sum + Number(sale.packingCharge), 0
    );
    const items = company.sales.reduce(
      (sum, sale) => sum + Number(sale.subtotal), 0
    );

    return {
      companyId: company.id,
      companyName: company.name,
      companyCode: company.code,
      salesCount: count,
      itemsRevenue: round2(items),
      packingRevenue: round2(packing),
      totalRevenue: round2(revenue),
      avgSaleValue: count > 0 ? round2(revenue / count) : 0,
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
