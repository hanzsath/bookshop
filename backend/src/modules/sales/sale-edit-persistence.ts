import { syncStockAlert } from '../stock/sync-stock-alert.js';
import { Prisma } from '@prisma/client';
import type { SaleEditInventoryAdjustment } from './sale-edit-rules.js';
import { reconcileSaleEditInventory } from './sale-edit-transaction.js';

export interface SaleEditPersistLine {
  itemId: string;
  skuSnapshot: string;
  quantity: number;
  unitCost: number;
  unitMarketPrice: number | null;
  unitPrice: number;
  lineTotal: number;
}

interface SaleEditItemRecord {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
}

export async function persistSaleEdit(
  tx: Prisma.TransactionClient,
  input: {
    saleId: string;
    studentId: string;
    saleNumber: string;
    userId: string;
    student: {
      studentNumber: string;
      barcode: string | null;
      fullName: string;
    };
    sale: {
      subtotal: number;
      packingCharge: number;
      grandTotal: number;
      notes: string | null;
    };
    lines: SaleEditPersistLine[];
    adjustments: readonly SaleEditInventoryAdjustment[];
    itemById: ReadonlyMap<string, SaleEditItemRecord>;
    auditDetails: Prisma.InputJsonValue;
  },
) {
  await reconcileSaleEditInventory(
    tx,
    input.adjustments,
    input.itemById,
    input.saleId,
    input.userId,
  );
  for (const { itemId } of input.adjustments) {
    const inventory = await tx.inventory.findUniqueOrThrow({ where: { itemId } });
    await syncStockAlert(tx, inventory);
  }
  await tx.student.update({
    where: { id: input.studentId },
    data: input.student,
  });
  await tx.saleItem.deleteMany({ where: { saleId: input.saleId } });
  await tx.sale.update({
    where: { id: input.saleId },
    data: input.sale,
  });
  await tx.saleItem.createMany({
    data: input.lines.map((line) => ({
      saleId: input.saleId,
      itemId: line.itemId,
      skuSnapshot: line.skuSnapshot,
      quantity: line.quantity,
      unitCost: new Prisma.Decimal(line.unitCost.toFixed(2)),
      unitMarketPrice: line.unitMarketPrice == null
        ? null
        : new Prisma.Decimal(line.unitMarketPrice.toFixed(2)),
      unitPrice: new Prisma.Decimal(line.unitPrice.toFixed(2)),
      lineTotal: new Prisma.Decimal(line.lineTotal.toFixed(2)),
    })),
  });
  await tx.auditLog.create({
    data: {
      userId: input.userId,
      action: 'sale.updated',
      entityType: 'sale',
      entityId: input.saleId,
      details: input.auditDetails,
    },
  });

  return tx.sale.findUnique({
    where: { id: input.saleId },
    include: {
      student: { include: { company: true } },
      items: { include: { item: true } },
      creator: { omit: { passwordHash: true } },
    },
  });
}
