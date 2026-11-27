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

  // The partial unique index is the concurrency-safe source of truth. This
  // preserves an existing unresolved alert and its original snapshot/read state.
  await tx.$executeRaw`
    INSERT INTO public.stock_alerts (
      item_id,
      quantity_at_alert,
      threshold_at_alert
    )
    VALUES (
      ${itemId}::uuid,
      ${quantity},
      ${lowStockThreshold}
    )
    ON CONFLICT (item_id)
    WHERE resolved_at IS NULL
    DO NOTHING
  `;
}
