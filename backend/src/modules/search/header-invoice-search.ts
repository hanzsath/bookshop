import { Prisma } from '@prisma/client';

/** Restrict header lookup to exact student identifiers and the selected company. */
export function headerInvoiceSearchWhere(
  companyId: string,
  identifier: string,
): Prisma.SaleWhereInput {
  return {
    companyId,
    student: {
      is: {
        OR: [
          { studentNumber: { equals: identifier, mode: 'insensitive' } },
          { barcode: { equals: identifier, mode: 'insensitive' } },
        ],
      },
    },
  };
}
