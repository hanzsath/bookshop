export const OTHER_INVOICE_MAX_ITEM_QUANTITY = 1_000_000;

export function isOtherInvoiceStockUnavailable(stockQuantity: number | null): boolean {
  return stockQuantity === null;
}

export function willOtherInvoiceResultInNegativeStock(
  stockQuantity: number | null,
  quantityValue: string | number,
): boolean {
  if (stockQuantity === null) return false;
  const quantity = typeof quantityValue === 'number' ? quantityValue : Number(quantityValue);
  return Number.isSafeInteger(quantity) && quantity > 0 && quantity <= OTHER_INVOICE_MAX_ITEM_QUANTITY
    && stockQuantity - quantity < 0;
}
