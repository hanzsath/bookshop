export function manualStockDecreaseMutation(itemId: string, quantityDelta: number) {
  if (!Number.isSafeInteger(quantityDelta) || quantityDelta >= 0) {
    throw new Error('Manual stock decrease must use a negative integer delta');
  }
  return {
    where: { itemId, quantity: { gte: -quantityDelta } },
    data: { quantity: { increment: quantityDelta } },
  };
}
