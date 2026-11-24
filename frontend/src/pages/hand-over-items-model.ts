export interface HandOverItemOption {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string | null;
}

export type HandOverLanguage = 'en' | 'si';

export function handOverItemName(item: HandOverItemOption, language: HandOverLanguage): string {
  return language === 'si' ? item.nameSi?.trim() || item.nameEn : item.nameEn;
}

export function handOverHeaders(items: Array<{ id: string; label: string }>): string[] {
  return ['Student Number', 'Barcode', 'Amount with Packing', ...items.map(({ label }) => label)];
}

export function displayHandOverQuantity(value: number | null | undefined): string | number {
  return value == null || value === 0 ? '—' : value;
}
