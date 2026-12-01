export const MIN_INVENTORY_QUANTITY = -2_147_483_648;
export const MAX_INVENTORY_QUANTITY = 2_147_483_647;

/** Return the supported signed-Int result for a stock receipt, or null if invalid. */
export function calculateStockInResult(currentQuantity: number, quantityAdded: number): number | null {
  if (!Number.isSafeInteger(currentQuantity) ||
      currentQuantity < MIN_INVENTORY_QUANTITY ||
      currentQuantity > MAX_INVENTORY_QUANTITY) return null;
  if (!Number.isSafeInteger(quantityAdded) ||
      quantityAdded <= 0 ||
      quantityAdded > MAX_INVENTORY_QUANTITY) return null;

  const resultingQuantity = currentQuantity + quantityAdded;
  if (!Number.isSafeInteger(resultingQuantity) ||
      resultingQuantity < MIN_INVENTORY_QUANTITY ||
      resultingQuantity > MAX_INVENTORY_QUANTITY) return null;
  return resultingQuantity;
}
