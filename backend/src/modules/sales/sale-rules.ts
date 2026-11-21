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
