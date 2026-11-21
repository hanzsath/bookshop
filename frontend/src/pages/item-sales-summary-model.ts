export type ItemSalesPreset = 'all_time' | 'today' | 'this_month' | 'custom';

export function buildItemSalesSummaryQuery(input: {
  preset: ItemSalesPreset;
  from: string;
  to: string;
  companySearch: string;
  itemSearch: string;
}): string | null {
  const params = new URLSearchParams({
    preset: input.preset,
    companySearch: input.companySearch.trim(),
    itemSearch: input.itemSearch.trim(),
  });
  if (input.preset === 'custom') {
    if (!input.from || !input.to || input.from > input.to) return null;
    params.set('from', input.from);
    params.set('to', input.to);
  }
  return params.toString();
}

export function formatItemColumnLabel(item: { nameEn: string; nameSi: string; sku: string }): string {
  const name = item.nameSi && item.nameEn && item.nameSi !== item.nameEn
    ? `${item.nameSi} / ${item.nameEn}`
    : item.nameEn || item.nameSi;
  return `${name} · ${item.sku}`;
}
