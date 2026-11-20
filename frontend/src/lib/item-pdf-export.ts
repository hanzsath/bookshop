export const ITEM_PDF_EXPORT_COLUMNS = [
  { id: 'sku', label: 'SKU' },
  { id: 'item', label: 'Item' },
  { id: 'cost', label: 'Cost (LKR)' },
  { id: 'market', label: 'Market (LKR)' },
  { id: 'selling', label: 'Selling (LKR)' },
  { id: 'availableStock', label: 'Available stock' },
  { id: 'studentBilling', label: 'Student billing' },
  { id: 'status', label: 'Status' },
] as const;

export type ItemPdfColumn = (typeof ITEM_PDF_EXPORT_COLUMNS)[number]['id'];
export type ItemPdfExportRequest = {
  columns: ItemPdfColumn[];
  scope: 'all' | 'matching';
  q: string;
  status: 'active' | 'inactive' | 'all';
  billing: 'all' | 'enabled' | 'disabled';
  stock: 'all' | 'low' | 'out';
  orientation: 'landscape' | 'portrait';
  includeCompanyHeader: boolean;
  includeGeneratedAt: boolean;
};

export function mayExportItemPdf(role: string | null | undefined): boolean {
  return role === 'superadmin';
}

export function toggleItemPdfColumn(
  selected: readonly ItemPdfColumn[],
  column: ItemPdfColumn,
): ItemPdfColumn[] {
  return selected.includes(column)
    ? selected.filter((selectedColumn) => selectedColumn !== column)
    : [...selected, column];
}

export function buildItemPdfExportRequest(input: ItemPdfExportRequest): ItemPdfExportRequest {
  return { ...input, columns: [...input.columns], q: input.q.trim() };
}
