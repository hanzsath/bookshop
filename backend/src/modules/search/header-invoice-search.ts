import { Prisma } from '@prisma/client';

/** Restrict header lookup to a student identifier and the selected company. */
export function headerInvoiceSearchWhere(
  companyId: string,
  identifier: string,
  match: 'exact' | 'partial' = 'exact',
): Prisma.SaleWhereInput {
  const operator = match === 'exact' ? 'equals' : 'contains';
  return {
    companyId,
    student: {
      is: {
        OR: [
          { studentNumber: { [operator]: identifier, mode: 'insensitive' } },
          { barcode: { [operator]: identifier, mode: 'insensitive' } },
        ],
      },
    },
  };
}

/** Partial matches exclude exact identifiers so exact invoice hits always rank first. */
export function headerInvoiceSearchPartialWhere(companyId: string, identifier: string): Prisma.SaleWhereInput {
  return {
    companyId,
    AND: [
      headerInvoiceSearchWhere(companyId, identifier, 'partial'),
      { NOT: headerInvoiceSearchWhere(companyId, identifier, 'exact') },
    ],
  };
}

export interface HeaderInvoiceSearchPagePlan {
  total: number;
  exactSkip: number;
  exactTake: number;
  partialSkip: number;
  partialTake: number;
  nextOffset: number;
  hasMore: boolean;
  truncated: boolean;
}

export function planHeaderInvoiceSearchPage(
  exactTotal: number,
  partialTotal: number,
  offset: number,
  limit: number,
): HeaderInvoiceSearchPagePlan {
  const exactSkip = Math.min(offset, exactTotal);
  const exactTake = offset < exactTotal ? Math.min(limit, exactTotal - offset) : 0;
  const partialSkip = Math.max(0, offset - exactTotal);
  const partialTake = Math.max(0, Math.min(limit - exactTake, partialTotal - partialSkip));
  const total = exactTotal + partialTotal;
  const nextOffset = offset + exactTake + partialTake;
  const truncated = total > nextOffset && nextOffset >= 5000;
  return { total, exactSkip, exactTake, partialSkip, partialTake, nextOffset, hasMore: total > nextOffset && !truncated, truncated };
}
