export interface SaleStockTransaction {
  inventory: {
    updateMany(args: {
      where: { itemId: string };
      data: { quantity: { decrement: number } };
    }): Promise<{ count: number }>;
    findUniqueOrThrow(args: { where: { itemId: string } }): Promise<{
      itemId: string;
      quantity: number;
      lowStockThreshold: number;
    }>;
  };
  stockMovement: {
    create(args: { data: {
      itemId: string;
      quantityDelta: number;
      reason: 'sale';
      referenceId: string;
      createdBy: string;
    } }): Promise<unknown>;
  };
}

/** Atomic arithmetic update: concurrent sales serialize at the inventory row. */
export async function recordSaleStockDeduction(
  tx: SaleStockTransaction,
  input: { itemId: string; quantity: number; saleId: string; userId: string },
) {
  const result = await tx.inventory.updateMany({
    where: { itemId: input.itemId },
    data: { quantity: { decrement: input.quantity } },
  });
  if (result.count !== 1) {
    throw Object.assign(new Error(`Inventory record not found for ${input.itemId}`), { status: 409 });
  }

  const inventory = await tx.inventory.findUniqueOrThrow({ where: { itemId: input.itemId } });
  await tx.stockMovement.create({
    data: {
      itemId: input.itemId,
      quantityDelta: -input.quantity,
      reason: 'sale',
      referenceId: input.saleId,
      createdBy: input.userId,
    },
  });
  return inventory;
}
