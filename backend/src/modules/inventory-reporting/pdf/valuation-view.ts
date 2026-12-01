import type { calculateReports } from '../calculations.js';
import { sumDecimalStrings } from './shared.js';

type ReportSet = ReturnType<typeof calculateReports>;
function safeSum(values: number[]): number {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(total)) throw new Error('PDF quantity aggregate is outside the safe integer range.');
  return total;
}
export interface ValuationPdfRow {
  sku: string;
  nameEn: string;
  isActive: boolean;
  unitCost: string | null;
  totalAddedStock: number;
  netInvoiceDepletion: number;
  signedAdjustments: number;
  signedReturns: number;
  signedOtherMovements: number;
  availableStock: number | null;
  estimatedAddedValue: string | null;
  estimatedInvoiceDepletionValue: string | null;
  estimatedAdjustmentValue: string | null;
  estimatedReturnsValue: string | null;
  estimatedOtherMovementValue: string | null;
  estimatedPositiveInventoryValue: string | null;
  estimatedNegativeStockDeficitValue: string | null;
  estimatedNetInventoryValue: string | null;
}
export interface ValuationPdfProjection {
  metadata: ReportSet['valuation']['metadata'];
  currency: 'LKR';
  valuationMethod: 'CURRENT_CATALOG_COST_ESTIMATE';
  costQuality: ReportSet['valuation']['summary'];
  summary: {
    totalAddedStock: number;
    netInvoiceDepletion: number;
    signedAdjustments: number;
    availableStock: number | null;
    estimatedAddedValue: string | null;
    estimatedInvoiceDepletionValue: string | null;
    estimatedAdjustmentValue: string | null;
    estimatedPositiveInventoryValue: string | null;
    estimatedNegativeStockDeficitValue: string | null;
    estimatedNetInventoryValue: string | null;
  };
  items: ValuationPdfRow[];
}

/** Presentation-only aggregation: sums already-calculated decimal strings from the finalized R2 DTO. */
export function createValuationPdfProjection(reports: ReportSet): ValuationPdfProjection {
  const activeBySku = new Map(reports.stock.items.map((item) => [item.sku, item.isActive]));
  const items = reports.valuation.items.map((item) => ({ ...item, isActive: activeBySku.get(item.sku) ?? false }));
  return {
    metadata: reports.valuation.metadata,
    currency: 'LKR',
    valuationMethod: 'CURRENT_CATALOG_COST_ESTIMATE',
    costQuality: reports.valuation.summary,
    summary: {
      totalAddedStock: safeSum(items.map((item) => item.totalAddedStock)),
      netInvoiceDepletion: safeSum(items.map((item) => item.netInvoiceDepletion)),
      signedAdjustments: safeSum(items.map((item) => item.signedAdjustments)),
      availableStock: items.some((item) => item.availableStock === null) ? null : safeSum(items.map((item) => item.availableStock ?? 0)),
      estimatedAddedValue: sumDecimalStrings(items.map((item) => item.estimatedAddedValue)),
      estimatedInvoiceDepletionValue: sumDecimalStrings(items.map((item) => item.estimatedInvoiceDepletionValue)),
      estimatedAdjustmentValue: sumDecimalStrings(items.map((item) => item.estimatedAdjustmentValue)),
      estimatedPositiveInventoryValue: reports.valuation.summary.positiveInventoryValue,
      estimatedNegativeStockDeficitValue: reports.valuation.summary.negativeStockDeficitValue,
      estimatedNetInventoryValue: reports.valuation.summary.netInventoryValue,
    },
    items,
  };
}
