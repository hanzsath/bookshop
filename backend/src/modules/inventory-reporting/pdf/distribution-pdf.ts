import type { calculateReports } from '../calculations.js';
import { COMPANY_CODES } from '../types.js';
import { createDistributionPdfProjection } from './distribution-view.js';
import { drawSummary, drawTableHeader, drawTableRow, drawWarnings, finishPdf, formatQuantity, MAX_PDF_ROWS, measureTableRowHeight, PdfRenderError, startContinuationPage, startPdf, startSectionPage, type PdfBranding, type PdfColumn } from './shared.js';

type DistributionReport = ReturnType<typeof calculateReports>['distribution'];
const COMPANY_LABELS: Record<(typeof COMPANY_CODES)[number], string> = { ALPHA1: 'Alpha 1', ALPHA2: 'Alpha 2', OMEGA1: 'Omega 1', OMEGA2: 'Omega 2', SIRIYO: 'Siriyo' };

export function stockDistributionPdfColumns(contentWidth: number): PdfColumn[] {
  const widths = [42, 122, 48, 39, 39, 42, 42, 39, 55, 55, 47, 62, 45, 62, 61];
  const labels = ['SKU', 'Item Name — English', 'Added', ...COMPANY_CODES.map((code) => COMPANY_LABELS[code]), 'Other Co.', 'Unmapped Qty', 'Other Billing', 'Adj. (signed)', 'Returns', 'Other Movements', 'Available'];
  const columns: PdfColumn[] = labels.map((label, i) => ({ key: `col-${i}`, label, width: i === 1 ? widths[i] + 1 : widths[i], align: i === 0 || i === 1 ? 'left' : 'right' }));
  // Allocate any rounding remainder to the name column so all columns meet the page edge exactly.
  const used = columns.reduce((n, column) => n + column.width, 0);
  columns[1].width += contentWidth - used;
  return columns;
}

export async function renderDistributionPdf(report: DistributionReport, branding: PdfBranding): Promise<Buffer> {
  if (report.items.length > MAX_PDF_ROWS) throw new PdfRenderError(413, 'PDF_TOO_MANY_ROWS', 'The distribution report exceeds the supported row limit.');
  const projection = createDistributionPdfProjection(report);
  const context = startPdf({ title: 'Stock Distribution Report', metadata: report.metadata, branding, tableFontSize: 8.2 });
  let y = drawSummary(context, [
    ['Overall status', report.metadata.reconciliationStatus.toUpperCase()], ['Ledger mismatches', formatQuantity(report.summary.ledgerMismatchCount)], ['Invoice mismatches', formatQuantity(report.summary.invoiceMismatchCount)], ['Total added stock', formatQuantity(report.summary.totalAddedStock)],
    ...COMPANY_CODES.map((code) => [COMPANY_LABELS[code], formatQuantity(projection.totals.companyQuantities[code])] as [string, string]),
    ['Other companies', formatQuantity(projection.totals.otherCompanyQuantity)], ['Unmapped company qty.', formatQuantity(projection.totals.unmappedCompanyQuantity)], ['Other Billing', formatQuantity(projection.totals.otherBillingQuantity)], ['Signed adjustments', formatQuantity(projection.totals.signedAdjustments)],
    ['Returns', formatQuantity(projection.totals.signedReturns)], ['Other movements', formatQuantity(projection.totals.otherMovements)], ['Available stock', formatQuantity(report.summary.availableStock)],
  ], context.bodyY);
  y = drawWarnings(context, report.metadata.dataQualityWarnings, y);
  const columns = stockDistributionPdfColumns(context.contentWidth);
  y = drawTableHeader(context, columns, y);
  let rowIndex = 0;
  for (const row of report.items) {
    const values = [row.sku, row.nameEn || 'Unnamed item', formatQuantity(row.totalAddedStock), ...COMPANY_CODES.map((code) => formatQuantity(row.companyQuantities[code] ?? 0)), formatQuantity(row.otherCompanyQuantity), formatQuantity(row.unmappedCompanyQuantity), formatQuantity(row.otherBillingQuantity), formatQuantity(row.signedAdjustments), formatQuantity(row.signedReturns), formatQuantity(row.otherNonInvoiceMovements), formatQuantity(row.availableStock)];
    if (y + measureTableRowHeight(context, columns, values) > context.pageHeight - 50) y = startContinuationPage(context, columns);
    y = drawTableRow(context, columns, values, y, rowIndex++);
  }
  const totals = ['TOTAL', `${report.items.length} items`, formatQuantity(report.summary.totalAddedStock), ...COMPANY_CODES.map((code) => formatQuantity(projection.totals.companyQuantities[code])), formatQuantity(projection.totals.otherCompanyQuantity), formatQuantity(projection.totals.unmappedCompanyQuantity), formatQuantity(projection.totals.otherBillingQuantity), formatQuantity(projection.totals.signedAdjustments), formatQuantity(projection.totals.signedReturns), formatQuantity(projection.totals.otherMovements), formatQuantity(report.summary.availableStock)];
  if (y + measureTableRowHeight(context, columns, totals, { bold: true, labelRow: true }) > context.pageHeight - 50) y = startContinuationPage(context, columns);
  y = drawTableRow(context, columns, totals, y, rowIndex, { bold: true, labelRow: true }) + 12;

  const reconciliationColumns: PdfColumn[] = [
    { key: 'sku', label: 'SKU', width: 70 }, { key: 'actual', label: 'Actual Stock', width: 110, align: 'right' },
    { key: 'ledger', label: 'Expected Ledger', width: 125, align: 'right' }, { key: 'ledgerDiff', label: 'Ledger Difference', width: 125, align: 'right' },
    { key: 'invoice', label: 'Expected Invoice', width: 125, align: 'right' }, { key: 'invoiceDiff', label: 'Invoice Difference', width: context.contentWidth - 555, align: 'right' },
  ];
  if (y + 45 > context.pageHeight - 50) {
    y = startSectionPage(context);
  }
  context.doc.font('Helvetica-Bold').fontSize(9).fillColor('#233F62').text('Reconciliation', 28, y);
  y += 15;
  y = drawTableHeader(context, reconciliationColumns, y);
  const mismatches = report.items.filter((row) => (row.ledgerDifference !== null && row.ledgerDifference !== 0) || (row.invoiceDifference !== null && row.invoiceDifference !== 0));
  if (!mismatches.length) {
    context.doc.font('Helvetica').fontSize(8).fillColor('#263445').text(report.summary.ledgerMismatchCount === 0 && report.summary.invoiceMismatchCount === 0 ? 'No item-level reconciliation differences were reported.' : 'No numeric differences; required source data is incomplete.', 32, y + 5, { width: context.contentWidth - 8 });
  } else {
    for (const row of mismatches) {
      const values = [row.sku, formatQuantity(row.availableStock), formatQuantity(row.expectedLedgerStock), formatQuantity(row.ledgerDifference), formatQuantity(row.expectedInvoiceStock), formatQuantity(row.invoiceDifference)];
      if (y + measureTableRowHeight(context, reconciliationColumns, values) > context.pageHeight - 50) y = startContinuationPage(context, reconciliationColumns);
      y = drawTableRow(context, reconciliationColumns, values, y, rowIndex++);
    }
  }
  return finishPdf(context);
}
