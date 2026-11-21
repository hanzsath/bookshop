import { assertMatrixWithinLimits } from './item-sales-summary-rules.js';

export interface SummaryCompany { id: string; name: string; code: string }
export interface SummaryItem { id: string; sku: string; nameEn: string; nameSi: string }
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
  const { companies, items } = input;
  assertMatrixWithinLimits(companies.length, items.length);
  const companyIds = new Set(companies.map(({ id }) => id));
  const itemIds = new Set(items.map(({ id }) => id));
  const byCell = new Map<string, number>();
  for (const row of input.aggregates) {
    if (!companyIds.has(row.companyId) || !itemIds.has(row.itemId)) continue;
    byCell.set(`${row.companyId}:${row.itemId}`, safeQuantity(row.quantity));
  }

  const itemTotals = items.map((item) => ({ ...item, quantity: 0 }));
  const itemIndex = new Map(itemTotals.map((item, index) => [item.id, index]));
  let grandTotal = 0;
  const rows = companies.map((company) => {
    const quantities: Record<string, number> = {};
    let total = 0;
    for (const item of items) {
      const quantity = byCell.get(`${company.id}:${item.id}`) ?? 0;
      quantities[item.id] = quantity;
      total += quantity;
      itemTotals[itemIndex.get(item.id)!].quantity += quantity;
    }
    if (!Number.isSafeInteger(total)) {
      throw Object.assign(new Error('Company quantity total exceeds the supported reporting range.'), { status: 413 });
    }
    grandTotal += total;
    return { companyId: company.id, companyName: company.name, companyCode: company.code, quantities, total };
  });
  if (!Number.isSafeInteger(grandTotal) || itemTotals.some(({ quantity }) => !Number.isSafeInteger(quantity))) {
    throw Object.assign(new Error('Report total exceeds the supported reporting range.'), { status: 413 });
  }

  return {
    companies: companies.map(({ id, name, code }) => ({ id, name, code })),
    items: itemTotals,
    rows,
    totals: { companyCount: companies.length, itemCount: items.length, grandTotal },
    generatedAt: input.generatedAt,
  };
}
