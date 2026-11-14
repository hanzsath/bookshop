import type { SaleEditInventoryAdjustment } from './sale-edit-rules.js';

interface InventoryClient {
  inventory: {
    updateMany(args: {
      where: {
        itemId: string;
        quantity?: { gte: number };
      };
      data: { quantity: { decrement?: number; increment?: number } };
    }): Promise<{ count: number }>;
    findUnique(args: {
      where: { itemId: string };
    }): Promise<{ quantity: number } | null>;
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

interface InventoryItem {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
}

export async function reconcileSaleEditInventory(
  tx: InventoryClient,
  adjustments: readonly SaleEditInventoryAdjustment[],
  items: ReadonlyMap<string, InventoryItem>,
  saleId: string,
  userId: string,
): Promise<void> {
  for (const { itemId, quantityDelta } of adjustments) {
    const item = items.get(itemId);

    if (quantityDelta > 0) {
      const result = await tx.inventory.updateMany({
        where: { itemId, quantity: { gte: quantityDelta } },
        data: { quantity: { decrement: quantityDelta } },
      });

      if (result.count !== 1) {
        const inventory = await tx.inventory.findUnique({ where: { itemId } });
        throw Object.assign(new Error('Insufficient stock'), {
          status: 409,
          shortages: [{
            itemId,
            sku: item?.sku ?? itemId,
            nameEn: item?.nameEn ?? 'Unknown item',
            nameSi: item?.nameSi ?? 'Unknown item',
            available: inventory?.quantity ?? 0,
            requested: quantityDelta,
          }],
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
