import { syncStockAlert } from '../stock/sync-stock-alert.js';
import { Prisma } from '@prisma/client';

export async function lockSaleForUpdate(
  tx: Prisma.TransactionClient,
  saleId: string,
) {
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM public.sales
    WHERE id = ${saleId}::uuid
    FOR UPDATE
  `;

  return tx.sale.findUnique({
    where: { id: saleId },
    include: {
      student: { include: { company: true } },
      items: { orderBy: { itemId: 'asc' } },
      company: true,
    },
  });
}

export async function voidSaleInTransaction(
  tx: Prisma.TransactionClient,
  input: {
    saleId: string;
    userId: string;
    reason: string;
  },
): Promise<void> {
  const sale = await lockSaleForUpdate(tx, input.saleId);
  if (!sale) {
    throw Object.assign(new Error('Not found'), { status: 404 });
  }
  if (sale.status === 'void') {
    throw Object.assign(new Error('Already voided'), { status: 400 });
  }
  if (sale.status !== 'completed') {
    throw Object.assign(
      new Error('Only completed sales can be voided'),
      { status: 400 },
    );
  }

  for (const line of sale.items) {
    const restored = await tx.inventory.updateMany({
      where: { itemId: line.itemId },
      data: { quantity: { increment: line.quantity } },
    });
    if (restored.count !== 1) {
      throw Object.assign(
        new Error(`Inventory record not found for ${line.itemId}`),
        { status: 409 },
      );
    }

    const inventory = await tx.inventory.findUniqueOrThrow({ where: { itemId: line.itemId } });
    await syncStockAlert(tx, inventory);

    await tx.stockMovement.create({
      data: {
        itemId: line.itemId,
        quantityDelta: line.quantity,
        reason: 'void_reversal',
        referenceId: sale.id,
        createdBy: input.userId,
      },
    });
  }

  await tx.sale.update({
    where: { id: sale.id },
    data: {
      status: 'void',
      voidedAt: new Date(),
      voidedBy: input.userId,
      voidReason: input.reason,
    },
  });

  await tx.auditLog.create({
    data: {
      userId: input.userId,
      action: 'sale.voided',
      entityType: 'sale',
      entityId: sale.id,
      details: { reason: input.reason },
    },
  });
}
