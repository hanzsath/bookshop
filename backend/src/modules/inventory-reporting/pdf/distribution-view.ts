import type { calculateReports } from '../calculations.js';
import { COMPANY_CODES } from '../types.js';
import { PdfRenderError } from './shared.js';

type DistributionReport = ReturnType<typeof calculateReports>['distribution'];
type Code = (typeof COMPANY_CODES)[number];
function safeSum(values: number[]): number {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(total)) throw new PdfRenderError(422, 'PDF_INVALID_QUANTITY', 'A report total cannot be safely formatted.');
  return total;
}

/** Presentation-only totals over already-finalized R2 row DTOs. */
export function createDistributionPdfProjection(report: DistributionReport) {
  return {
    report,
    totals: {
      companyQuantities: Object.fromEntries(COMPANY_CODES.map((code) => [code, safeSum(report.items.map((row) => row.companyQuantities[code] ?? 0))])) as Record<Code, number>,
      otherCompanyQuantity: safeSum(report.items.map((row) => row.otherCompanyQuantity)),
      unmappedCompanyQuantity: safeSum(report.items.map((row) => row.unmappedCompanyQuantity)),
      otherBillingQuantity: safeSum(report.items.map((row) => row.otherBillingQuantity)),
      signedAdjustments: safeSum(report.items.map((row) => row.signedAdjustments)),
      signedReturns: safeSum(report.items.map((row) => row.signedReturns)),
      otherMovements: safeSum(report.items.map((row) => row.otherNonInvoiceMovements)),
    },
  };
}
