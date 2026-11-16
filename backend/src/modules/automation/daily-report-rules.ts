const COLOMBO_OFFSET_MINUTES = 5 * 60 + 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type MovementTotals = {
  sale: number;
  saleEdit: number;
  voidReversal: number;
};

export type ItemMovementSummary = {
  grossSold: number;
  saleCorrectionStockDelta: number;
  voidRestored: number;
  netSold: number;
};

export function addMovementToTotals(
  totals: MovementTotals,
  reason: string,
  quantity: number,
): MovementTotals {
  if (reason === 'sale') totals.sale += quantity;
  if (reason === 'sale_edit' || reason === 'other_invoice_edit') {
    totals.saleEdit += quantity;
  }
  if (reason === 'void_reversal') totals.voidReversal += quantity;
  return totals;
}

export function parseReportDate(date: string): {
  start: Date;
  end: Date;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Date must use YYYY-MM-DD format');
  }

  const [year, month, day] = date.split('-').map(Number);
  const localMidnightAsUtc = Date.UTC(year, month - 1, day);

  const check = new Date(localMidnightAsUtc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error('Invalid calendar date');
  }

  const start = new Date(
    localMidnightAsUtc - COLOMBO_OFFSET_MINUTES * 60 * 1000,
  );

  return {
    start,
    end: new Date(start.getTime() + DAY_MS),
  };
}

export function summarizeItemMovements(
  movements: MovementTotals,
): ItemMovementSummary {
  const grossSold = Math.max(0, -movements.sale);

  return {
    grossSold,
    saleCorrectionStockDelta: movements.saleEdit,
    voidRestored: Math.max(0, movements.voidReversal),
    netSold: -(
      movements.sale +
      movements.saleEdit +
      movements.voidReversal
    ),
  };
}

export type StockStatus = 'critical' | 'out' | 'low' | 'normal';

export function getStockStatus(
  quantity: number,
  threshold: number,
): StockStatus {
  if (quantity < 0) return 'critical';
  if (quantity === 0) return 'out';
  if (quantity <= threshold) return 'low';
  return 'normal';
}
