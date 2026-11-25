export type ItemSalesPreset = 'all_time' | 'today' | 'this_month' | 'custom';

export function buildItemSalesSummaryQuery(input: {
  preset: ItemSalesPreset;
  from: string;
  to: string;
  companyIds?: string[] | null;
  itemSearch: string;
}): string | null {
  const params = new URLSearchParams({ preset: input.preset, itemSearch: input.itemSearch.trim() });
  if (input.companyIds !== undefined && input.companyIds !== null) params.set('companyIds', input.companyIds.join(','));
  if (input.preset === 'custom') {
    if (!input.from || !input.to || input.from > input.to) return null;
    params.set('from', input.from);
    params.set('to', input.to);
  }
  return params.toString();
}

const skuCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export interface SummaryItemOption { id: string; sku: string | null; nameEn: string | null; nameSi?: string | null }
export function compareSummarySku(left: SummaryItemOption, right: SummaryItemOption): number {
  const a = left.sku?.trim() ?? '';
  const b = right.sku?.trim() ?? '';
  if (!a && b) return 1;
  if (a && !b) return -1;
  return skuCollator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0)
    || (left.nameEn ?? '').localeCompare(right.nameEn ?? '') || left.id.localeCompare(right.id);
}
export function filterSummaryItems(items: readonly SummaryItemOption[], search: string): SummaryItemOption[] {
  const normalized = search.trim().toLocaleLowerCase();
  return [...items]
    .filter((item) => !normalized || `${item.sku ?? ''} ${item.nameEn ?? ''}`.toLocaleLowerCase().includes(normalized))
    .sort(compareSummarySku);
}

export function formatItemColumnLabel(item: SummaryItemOption): string { return item.nameEn?.trim() || 'Unnamed item'; }
