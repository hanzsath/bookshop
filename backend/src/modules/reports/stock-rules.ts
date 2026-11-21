export type InventoryStockStatus = 'out' | 'low' | 'ok';

export function getInventoryStockStatus(quantity: number, threshold: number): InventoryStockStatus {
  if (quantity <= 0) return 'out';
  if (quantity <= threshold) return 'low';
  return 'ok';
}
