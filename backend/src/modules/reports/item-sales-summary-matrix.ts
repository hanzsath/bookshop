import { assertMatrixWithinLimits } from './item-sales-summary-rules.js';
import { sortHandOverItemsBySku } from '../exports/hand-over-items.js';

export interface SummaryCompany { id: string; name: string; code: string }
export interface SummaryItem { id: string; sku: string | null; nameEn: string | null; nameSi?: string | null }
export interface SummaryAggregate { companyId: string; itemId: string; quantity: bigint | number }

function safeQuantity(value: bigint | number): number {
  const result = typeof value === 'bigint' ? Number(value) : value;
  if (!Number.isSafeInteger(result) || result < 0) {
    throw Object.assign(new Error('Aggregated quantity exceeds the supported reporting range.'), { status: 413 });
  }
  return result;
}

export function buildItemSalesSummaryMatrix(input: {
  companies: SummaryCompany[];
  items: SummaryItem[];
  aggregates: SummaryAggregate[];
  generatedAt: string;
}) {
  const companies = [...input.companies].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const items = sortHandOverItemsBySku(input.items);
  assertMatrixWithinLimits(companies.length, items.length);
  const companyIds = new Set(companies.map(({ id }) => id));
  const itemIds = new Set(items.map(({ id }) => id));
  const byCell = new Map<string, number>();
  for (const row of input.aggregates) {
    if (!companyIds.has(row.companyId) || !itemIds.has(row.itemId)) continue;
    byCell.set(`${row.companyId}:${row.itemId}`, safeQuantity(row.quantity));
  }

  const companyTotals = companies.map((company) => ({ ...company, quantity: 0 }));
  const companyIndex = new Map(companyTotals.map((company, index) => [company.id, index]));
  let grandTotal = 0;
  const rows = items.map((item) => {
    const quantities: Record<string, number> = {};
    let total = 0;
    for (const company of companies) {
      const quantity = byCell.get(`${company.id}:${item.id}`) ?? 0;
      quantities[company.id] = quantity;
      total += quantity;
      companyTotals[companyIndex.get(company.id)!].quantity += quantity;
    }
    if (!Number.isSafeInteger(total)) throw Object.assign(new Error('Item quantity total exceeds the supported reporting range.'), { status: 413 });
    grandTotal += total;
    return { id: item.id, sku: item.sku, nameEn: item.nameEn?.trim() || null, quantities, total };
  });
  if (!Number.isSafeInteger(grandTotal) || companyTotals.some(({ quantity }) => !Number.isSafeInteger(quantity))) {
    throw Object.assign(new Error('Report total exceeds the supported reporting range.'), { status: 413 });
  }
  return {
    companies: companyTotals,
    items: rows,
    totals: { companyCount: companies.length, itemCount: items.length, grandTotal },
    generatedAt: input.generatedAt,
  };
}
