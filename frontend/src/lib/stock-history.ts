export interface StockHistoryMovementRecord {
  quantityDelta: number;
  reason: string;
  referenceId: string | null;
}

export function isStockHistoryMovement(movement: StockHistoryMovementRecord): boolean {
  if (movement.quantityDelta === 0) return false;
  if (
    movement.reason === 'sale' ||
    movement.reason === 'sale_edit' ||
    movement.reason === 'other_invoice_edit'
  ) return false;
  return movement.reason === 'void_reversal' || !movement.referenceId;
}
