import type { SaleEditInventoryAdjustment } from './sale-edit-rules.js';

interface InventoryClient {
  inventory: {
    updateMany(args: {
      where: {
        itemId: string;
      };
      data: { quantity: { decrement?: number; increment?: number } };
    }): Promise<{ count: number }>;
  };
  stockMovement: {
    create(args: {
      data: {
        itemId: string;
        quantityDelta: number;
        reason: 'sale_edit';
        referenceId: string;
        createdBy: string;
      };
    }): Promise<unknown>;
  };
}

export async function reconcileSaleEditInventory(
  tx: InventoryClient,
  adjustments: readonly SaleEditInventoryAdjustment[],
  saleId: string,
  userId: string,
): Promise<void> {
  for (const { itemId, quantityDelta } of adjustments) {
    if (quantityDelta > 0) {
      const result = await tx.inventory.updateMany({
        where: { itemId },
        data: { quantity: { decrement: quantityDelta } },
      });

      if (result.count !== 1) {
        throw Object.assign(new Error(`Inventory record not found for ${itemId}`), {
          status: 409,
        });
      }
    } else {
      const result = await tx.inventory.updateMany({
        where: { itemId },
        data: { quantity: { increment: -quantityDelta } },
      });
      if (result.count !== 1) {
        throw Object.assign(
          new Error(`Inventory record not found for ${itemId}`),
          { status: 409 },
        );
      }
    }

    await tx.stockMovement.create({
      data: {
        itemId,
        quantityDelta: -quantityDelta,
        reason: 'sale_edit',
        referenceId: saleId,
        createdBy: userId,
      },
    });
  }
}
