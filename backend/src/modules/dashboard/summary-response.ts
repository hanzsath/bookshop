import type { Prisma } from '@prisma/client';

export const DASHBOARD_RECENT_SALE_SELECT = {
  id: true,
  saleNumber: true,
  grandTotal: true,
  createdAt: true,
  student: {
    select: {
      studentNumber: true,
      barcode: true,
    },
  },
} satisfies Prisma.SaleSelect;

export type DashboardRecentSale = Prisma.SaleGetPayload<{
  select: typeof DASHBOARD_RECENT_SALE_SELECT;
}>;

export function toDashboardRecentSale(sale: DashboardRecentSale) {
  return {
    id: sale.id,
    saleNumber: sale.saleNumber,
    grandTotal: Number(sale.grandTotal),
    createdAt: sale.createdAt.toISOString(),
    student: {
      studentNumber: sale.student.studentNumber,
      barcode: sale.student.barcode,
    },
  };
}
