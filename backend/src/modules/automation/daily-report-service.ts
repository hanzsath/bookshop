import { prisma } from '../../config/database.js';
import {
  getStockStatus,
  parseReportDate,
  summarizeItemMovements,
  type MovementTotals,
} from './daily-report-rules.js';

const REPORTED_REASONS = ['sale', 'sale_edit', 'void_reversal'];

export async function getDailyStockReport(date: string) {
  const { start, end } = parseReportDate(date);

  const [items, movementGroups, unresolvedAlertCount] = await Promise.all([
    prisma.item.findMany({
      where: { isActive: true },
      select: {
        id: true,
        sku: true,
        nameEn: true,
        nameSi: true,
        inventory: {
          select: {
            quantity: true,
            lowStockThreshold: true,
            updatedAt: true,
          },
        },
      },
      orderBy: { sku: 'asc' },
    }),

    prisma.stockMovement.groupBy({
      by: ['itemId', 'reason'],
      where: {
        createdAt: {
          gte: start,
          lt: end,
        },
        reason: { in: REPORTED_REASONS },
      },
      _sum: { quantityDelta: true },
    }),

    prisma.stockAlert.count({
      where: { resolvedAt: null },
    }),
  ]);

  const movementsByItem = new Map<string, MovementTotals>();

  for (const group of movementGroups) {
    const current = movementsByItem.get(group.itemId) ?? {
      sale: 0,
      saleEdit: 0,
      voidReversal: 0,
    };

    const quantity = group._sum.quantityDelta ?? 0;

    if (group.reason === 'sale') current.sale = quantity;
    if (group.reason === 'sale_edit') current.saleEdit = quantity;
    if (group.reason === 'void_reversal') current.voidReversal = quantity;

    movementsByItem.set(group.itemId, current);
  }

  const reportItems = items.map((item) => {
    const inventory = item.inventory;
    const quantity = inventory?.quantity ?? 0;
    const threshold = inventory?.lowStockThreshold ?? 10;

    const movement = summarizeItemMovements(
      movementsByItem.get(item.id) ?? {
        sale: 0,
        saleEdit: 0,
        voidReversal: 0,
      },
    );

    return {
      sku: item.sku,
      name: item.nameEn,
      nameSi: item.nameSi,
      quantity,
      lowStockThreshold: threshold,
      status: inventory
        ? getStockStatus(quantity, threshold)
        : 'missing_inventory',
      inventoryRecordExists: Boolean(inventory),
      inventoryUpdatedAt: inventory?.updatedAt ?? null,
      ...movement,
    };
  });

  const totals = reportItems.reduce(
    (result, item) => ({
      itemCount: result.itemCount + 1,
      currentStock: result.currentStock + item.quantity,
      grossSold: result.grossSold + item.grossSold,
      saleCorrectionStockDelta:
        result.saleCorrectionStockDelta + item.saleCorrectionStockDelta,
      voidRestored: result.voidRestored + item.voidRestored,
      netSold: result.netSold + item.netSold,
      lowStockItems: result.lowStockItems + (item.status === 'low' ? 1 : 0),
      outOfStockItems: result.outOfStockItems + (item.status === 'out' ? 1 : 0),
      criticalStockItems:
        result.criticalStockItems + (item.status === 'critical' ? 1 : 0),
      missingInventoryItems:
        result.missingInventoryItems +
        (item.status === 'missing_inventory' ? 1 : 0),
    }),
    {
      itemCount: 0,
      currentStock: 0,
      grossSold: 0,
      saleCorrectionStockDelta: 0,
      voidRestored: 0,
      netSold: 0,
      lowStockItems: 0,
      outOfStockItems: 0,
      criticalStockItems: 0,
      missingInventoryItems: 0,
    },
  );

  return {
    reportDate: date,
    timezone: 'Asia/Colombo',
    generatedAt: new Date().toISOString(),
    period: {
      start: start.toISOString(),
      endExclusive: end.toISOString(),
    },
    totals: {
      ...totals,
      unresolvedStockAlerts: unresolvedAlertCount,
    },
    items: reportItems,
  };
}
