const MIN_INVENTORY_QUANTITY = -2_147_483_648;
const MAX_INVENTORY_QUANTITY = 2_147_483_647;

/** Keep Stock In preview validation aligned with PostgreSQL's signed INTEGER range. */
export function isSupportedStockInResult(currentQuantity: number, quantityAdded: number): boolean {
  if (!Number.isSafeInteger(currentQuantity) ||
      currentQuantity < MIN_INVENTORY_QUANTITY ||
      currentQuantity > MAX_INVENTORY_QUANTITY) return false;
  if (!Number.isSafeInteger(quantityAdded) ||
      quantityAdded <= 0 ||
      quantityAdded > MAX_INVENTORY_QUANTITY) return false;

  const resultingQuantity = currentQuantity + quantityAdded;
  return Number.isSafeInteger(resultingQuantity) &&
    resultingQuantity >= MIN_INVENTORY_QUANTITY &&
    resultingQuantity <= MAX_INVENTORY_QUANTITY;
}
