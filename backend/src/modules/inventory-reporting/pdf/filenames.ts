import type { calculateReports } from '../calculations.js';
import { PdfRenderError } from './shared.js';

type PdfKey = 'stock' | 'distribution' | 'additions' | 'valuation';
type ReportSet = ReturnType<typeof calculateReports>;
const TITLES: Record<PdfKey, string> = { stock: 'Stock_Report', distribution: 'Stock_Distribution', additions: 'Stock_Additions', valuation: 'Stock_Valuation' };
export function inventoryPdfFilename(key: PdfKey, reportDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) throw new PdfRenderError(503, 'REPORT_METADATA_INVALID', 'The report date is unavailable.');
  return `Bookshop_${TITLES[key]}_${reportDate}.pdf`;
}
export function filenameFromReport(key: PdfKey, reports: ReportSet): string {
  return inventoryPdfFilename(key, reports[key].metadata.reportDate);
}
