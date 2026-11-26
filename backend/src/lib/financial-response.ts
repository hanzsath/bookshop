import { Prisma } from '@prisma/client';

/** Remove internal/current catalogue pricing recursively from sale API responses. */
export function stripSaleInternalPricingDeep<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripSaleInternalPricingDeep) as T;
  if (!value || typeof value !== 'object') return value;
  // Preserve the JSON representations of Prisma values before traversing plain
  // response records. Recursing into these instances strips their prototypes.
  if (value instanceof Date || Prisma.Decimal.isDecimal(value)) return value;
  const object = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(object)) {
    if (key === 'unitCost' || key === 'costPrice' || key === 'marketPrice') continue;
    result[key] = stripSaleInternalPricingDeep(child);
  }
  return result as T;
}

/** Report financial fields remain available only to administrative roles with finance:view. */
export function mayExposeReportFinancials(role: string, financeAllowed: boolean): boolean {
  return (role === 'superadmin' || role === 'admin') && financeAllowed;
}

const financialAuditKeys = new Set([
  'costPrice', 'marketPrice', 'sellingPrice', 'unitCost', 'unitCostSnapshot',
  'unitMarketPrice', 'marketPriceSnapshot', 'unitPrice', 'lineTotal',
  'subtotal', 'grandTotal', 'packingCharge', 'discountAmount', 'discountPercent',
  'revenue', 'profit', 'marginPct', 'stockValueAtCost', 'stockValueAtSelling',
  'itemsRevenue', 'packingRevenue', 'totalRevenue', 'amount', 'cogs',
]);

export function stripFinancialAuditDetails<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripFinancialAuditDetails) as T;
  if (!value || typeof value !== 'object') return value;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (!financialAuditKeys.has(key)) result[key] = stripFinancialAuditDetails(child);
  }
  return result as T;
}
