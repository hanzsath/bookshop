import { z } from 'zod';

export const packingChargeSchema = z.coerce
  .number()
  .finite()
  .min(0)
  .max(100000)
  .refine(
    (value) =>
      Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    {
      message: 'Packing charge must have no more than 2 decimal places',
    },
  )
  .optional();

export interface StudentBillingItem {
  studentBillingEnabled: boolean;
}

export function getStudentBillingDisabledItems<T extends StudentBillingItem>(
  items: readonly T[],
): T[] {
  return items.filter((item) => !item.studentBillingEnabled);
}

export interface StockCheckItem {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  inventory?: { quantity: number } | null;
}

export interface StockShortage {
  itemId: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  available: number;
  requested: number;
}

export function getStockShortages<T extends StockCheckItem>(
  items: readonly T[],
  requestedQuantities: ReadonlyMap<string, number>,
): StockShortage[] {
  return items
    .filter(
      (item) =>
        (item.inventory?.quantity ?? 0) <
        (requestedQuantities.get(item.id) ?? 0),
    )
    .map((item) => ({
      itemId: item.id,
      sku: item.sku,
      nameEn: item.nameEn,
      nameSi: item.nameSi,
      available: item.inventory?.quantity ?? 0,
      requested: requestedQuantities.get(item.id) ?? 0,
    }));
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface SaleCalculationLine {
  unitPrice: number;
  quantity: number;
}

export interface SaleTotals {
  lineTotals: number[];
  subtotal: number;
  grandTotal: number;
}

export function calculateSaleTotals(
  lines: readonly SaleCalculationLine[],
  packingCharge: number,
): SaleTotals {
  const lineTotals = lines.map((line) =>
    round2(line.unitPrice * line.quantity),
  );

  let subtotal = 0;

  for (const lineTotal of lineTotals) {
    subtotal = round2(subtotal + lineTotal);
  }

  return {
    lineTotals,
    subtotal,
    grandTotal: round2(subtotal + packingCharge),
  };
}
