import type { Prisma } from '@prisma/client';
import { syncStockAlert } from '../stock/sync-stock-alert.js';

export type OtherInvoiceStockMovementReason = 'sale' | 'other_invoice_edit';

/** Apply a signed inventory delta atomically within the caller's transaction. */
export async function applyOtherInvoiceInventoryAdjustment(
  tx: Prisma.TransactionClient,
  input: {
    itemId: string;
    quantityDelta: number;
    reason: OtherInvoiceStockMovementReason;
    referenceId: string;
    createdBy: string;
    note: string;
  },
): Promise<boolean> {
  if (!Number.isSafeInteger(input.quantityDelta) || input.quantityDelta === 0) {
    throw new Error('Other Invoice inventory adjustment must be a non-zero safe integer');
  }

  const updated = await tx.inventory.updateMany({
    where: { itemId: input.itemId },
    data: {
      quantity: input.quantityDelta > 0
        ? { increment: input.quantityDelta }
        : { decrement: -input.quantityDelta },
    },
  });
  if (updated.count !== 1) return false;

  const inventory = await tx.inventory.findUniqueOrThrow({
    where: { itemId: input.itemId },
  });
  await tx.stockMovement.create({
    data: {
      itemId: input.itemId,
      quantityDelta: input.quantityDelta,
      reason: input.reason,
      referenceId: input.referenceId,
      createdBy: input.createdBy,
      note: input.note,
    },
  });
  await syncStockAlert(tx, inventory);
  return true;
}
