import { z } from 'zod';

function isDateOnly(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateDateRange(
  value: { from: string; to: string },
  context: z.RefinementCtx,
) {
  if (value.from > value.to || !isDateOnly(value.from) || !isDateOnly(value.to)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['from'],
      message: 'A valid date range is required.',
    });
  }
}

export const OverviewQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  companyId: z.string().uuid().optional(),
  grouping: z.enum(['day', 'week', 'month']).default('day'),
}).superRefine(validateDateRange);

export const OverviewDrilldownSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  companyId: z.string().uuid().optional(),
  type: z.enum(['revenue', 'packing', 'salary', 'expense', 'item', 'cogs', 'profit']),
  itemId: z.string().uuid().optional(),
}).superRefine((value, context) => {
  validateDateRange(value, context);
  if (value.type === 'item' && !value.itemId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['itemId'],
      message: 'An item ID is required for item details.',
    });
  }
});

export function getReportDateRange(from: string, to: string) {
  return {
    fromDate: new Date(`${from}T00:00:00.000Z`),
    toDate: new Date(`${to}T23:59:59.999Z`),
  };
}

export function monthStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateOverviewFinancials({
  itemsRevenue,
  cogs,
  packingRevenue,
  salaryExpense,
  otherExpenses,
  companySelected,
}: {
  itemsRevenue: number;
  cogs: number;
  packingRevenue: number;
  salaryExpense: number;
  otherExpenses: number;
  companySelected: boolean;
}) {
  const roundedItemsRevenue = round2(itemsRevenue);
  const roundedCogs = round2(cogs);
  const grossProfit = round2(roundedItemsRevenue - roundedCogs);
  return {
    itemsRevenue: roundedItemsRevenue,
    cogs: roundedCogs,
    grossProfit,
    packingRevenue: round2(packingRevenue),
    salaryExpense: round2(salaryExpense),
    otherExpenses: round2(otherExpenses),
    operatingProfit: companySelected
      ? null
      : round2(grossProfit + packingRevenue - salaryExpense - otherExpenses),
  };
}
