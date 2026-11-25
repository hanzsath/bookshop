export interface HandOverItemOption {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string | null;
}

export type HandOverLanguage = 'en' | 'si';

const handOverSkuCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function compareHandOverItemSku(left: HandOverItemOption, right: HandOverItemOption): number {
  const leftSku = left.sku?.trim() ?? '';
  const rightSku = right.sku?.trim() ?? '';
  if (!leftSku && rightSku) return 1;
  if (leftSku && !rightSku) return -1;
  const natural = handOverSkuCollator.compare(leftSku, rightSku);
  if (natural !== 0) return natural;
  const exact = leftSku < rightSku ? -1 : leftSku > rightSku ? 1 : 0;
  return exact || left.nameEn.localeCompare(right.nameEn) || left.id.localeCompare(right.id);
}

export function sortHandOverItemsBySku(items: readonly HandOverItemOption[]): HandOverItemOption[] {
  return [...items].sort(compareHandOverItemSku);
}

export function toggleHandOverItemSelection(
  selectedItemIds: string[],
  itemId: string,
  checked: boolean,
): string[] {
  const alreadySelected = selectedItemIds.includes(itemId);
  if (checked) return alreadySelected ? selectedItemIds : [...selectedItemIds, itemId];
  if (!alreadySelected) return selectedItemIds;
  return selectedItemIds.filter((selectedId) => selectedId !== itemId);
}

export function filterHandOverItems(items: readonly HandOverItemOption[], query: string): HandOverItemOption[] {
  const search = query.trim().toLocaleLowerCase();
  const sorted = sortHandOverItemsBySku(items);
  if (!search) return sorted;
  return sorted.filter((item) => [item.sku ?? '', item.nameEn, item.nameSi || '']
    .some((value) => value.toLocaleLowerCase().includes(search)));
}

export function handOverItemName(item: HandOverItemOption, language: HandOverLanguage): string {
  return language === 'si' ? item.nameSi?.trim() || item.nameEn : item.nameEn;
}

export function handOverHeaders(items: Array<{ id: string; label: string }>): string[] {
  return ['Student Number', 'Barcode', 'Amount with Packing', ...items.map(({ label }) => label)];
}

export function displayHandOverQuantity(value: number | null | undefined): string | number {
  return value == null || value === 0 ? '—' : value;
}
