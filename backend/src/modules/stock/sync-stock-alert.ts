import type { Prisma } from '@prisma/client';

export async function syncStockAlert(
  tx: Prisma.TransactionClient,
  { itemId, quantity, lowStockThreshold }: {
    itemId: string;
    quantity: number;
    lowStockThreshold: number;
  },
): Promise<void> {
  const where = { itemId, resolvedAt: null };

  if (quantity > lowStockThreshold) {
    await tx.stockAlert.updateMany({ where, data: { resolvedAt: new Date() } });
    return;
  }

  const existing = await tx.stockAlert.findFirst({ where, select: { id: true } });
  if (!existing) {
    await tx.stockAlert.create({
      data: { itemId, quantityAtAlert: quantity, thresholdAtAlert: lowStockThreshold },
    });
  }
}
