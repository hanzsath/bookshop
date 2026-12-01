import type { ValuationPdfProjection } from './valuation-view.js';
import { drawSummary, drawTableHeader, drawTableRow, drawWarnings, finishPdf, formatLkr, formatQuantity, MAX_PDF_ROWS, measureTableRowHeight, PdfRenderError, startContinuationPage, startPdf, type PdfBranding, type PdfColumn } from './shared.js';

export async function renderValuationPdf(report: ValuationPdfProjection, branding: PdfBranding): Promise<Buffer> {
  if (report.items.length > MAX_PDF_ROWS) throw new PdfRenderError(413, 'PDF_TOO_MANY_ROWS', 'The valuation report exceeds the supported row limit.');
  const context = startPdf({ title: 'Inventory Stock Valuation', subtitle: 'Current Catalog Cost Estimate · LKR', metadata: report.metadata, branding, confidential: true, tableFontSize: 8.2 });
  let y = drawSummary(context, [
    ['Estimated added stock value', formatLkr(report.summary.estimatedAddedValue)], ['Estimated invoice depletion value', formatLkr(report.summary.estimatedInvoiceDepletionValue)], ['Estimated adjustment value', formatLkr(report.summary.estimatedAdjustmentValue)], ['Positive inventory value', formatLkr(report.summary.estimatedPositiveInventoryValue)],
    ['Negative stock deficit value', formatLkr(report.summary.estimatedNegativeStockDeficitValue)], ['Net inventory value', formatLkr(report.summary.estimatedNetInventoryValue)], ['Missing costs', formatQuantity(report.costQuality.missingCostCount)], ['Invalid costs', formatQuantity(report.costQuality.invalidCostCount)],
    ['Zero costs', formatQuantity(report.costQuality.zeroCostCount)], ['Method', 'Current catalog cost estimate'],
  ], context.bodyY);
  const valuationCaveat = 'Current catalog cost estimate only. Not historical purchasing expenditure, actual cost of goods sold, FIFO valuation, weighted-average valuation, or profit.';
  context.doc.font('Helvetica').fontSize(8.5).fillColor('#526174').text(valuationCaveat, 28, y, { width: context.contentWidth, lineBreak: false, ellipsis: true, characterSpacing: 0 });
  y += 14;
  y = drawWarnings(context, report.metadata.dataQualityWarnings, y);
  const columns: PdfColumn[] = [
    { key: 'sku', label: 'Item No. / SKU', width: 52, wrap: false },
    { key: 'name', label: 'Item Name — English', width: 125 },
    { key: 'cost', label: 'Unit Cost (LKR)', width: 66, align: 'right' },
    { key: 'addedQty', label: 'Stock Added', width: 55, align: 'right' },
    { key: 'depletionQty', label: 'Net Invoice Depletion', width: 69, align: 'right' },
    { key: 'adjustments', label: 'Adjustments (signed)', width: 75, align: 'right' },
    { key: 'available', label: 'Available Stock', width: 60, align: 'right' },
    { key: 'addedValue', label: 'Estimated Added Value (LKR)', width: 84, align: 'right' },
    { key: 'depletionValue', label: 'Estimated Depletion Value (LKR)', width: 92, align: 'right' },
    { key: 'remainingValue', label: 'Remaining Value (LKR)', width: context.contentWidth - 678, align: 'right' },
  ];
  y = drawTableHeader(context, columns, y);
  let rowIndex = 0;
  for (const row of report.items) {
    const name = row.isActive ? row.nameEn || 'Unnamed item' : `${row.nameEn || 'Unnamed item'} · INACTIVE`;
    const values = [row.sku, name, formatLkr(row.unitCost), formatQuantity(row.totalAddedStock), formatQuantity(row.netInvoiceDepletion), formatQuantity(row.signedAdjustments), formatQuantity(row.availableStock), formatLkr(row.estimatedAddedValue), formatLkr(row.estimatedInvoiceDepletionValue), formatLkr(row.estimatedNetInventoryValue)];
    if (y + measureTableRowHeight(context, columns, values) > context.pageHeight - 50) y = startContinuationPage(context, columns);
    y = drawTableRow(context, columns, values, y, rowIndex++);
  }
  const totals = ['TOTAL', `${report.items.length} items`, '', formatQuantity(report.summary.totalAddedStock), formatQuantity(report.summary.netInvoiceDepletion), formatQuantity(report.summary.signedAdjustments), formatQuantity(report.summary.availableStock), formatLkr(report.summary.estimatedAddedValue), formatLkr(report.summary.estimatedInvoiceDepletionValue), formatLkr(report.summary.estimatedNetInventoryValue)];
  if (y + measureTableRowHeight(context, columns, totals, { bold: true, labelRow: true }) > context.pageHeight - 50) y = startContinuationPage(context, columns);
  y = drawTableRow(context, columns, totals, y, rowIndex++, { bold: true, labelRow: true }) + 12;

  const movementColumns: PdfColumn[] = [
    { key: 'sku', label: 'SKU', width: 60 }, { key: 'name', label: 'Item Name', width: 260 },
    { key: 'returns', label: 'Signed Returns', width: 100, align: 'right' }, { key: 'returnValue', label: 'Returns Estimate (LKR)', width: 135, align: 'right' },
    { key: 'other', label: 'Signed Other Movements', width: 140, align: 'right' }, { key: 'otherValue', label: 'Other Estimate (LKR)', width: context.contentWidth - 695, align: 'right' },
  ];
  const separateMovements = report.items.filter((row) => row.signedReturns !== 0 || row.signedOtherMovements !== 0);
  if (y + 40 > context.pageHeight - 50) y = startContinuationPage(context, movementColumns);
  context.doc.font('Helvetica-Bold').fontSize(9).fillColor('#233F62').text('Returns and Other Movements', 28, y);
  y += 15;
  y = drawTableHeader(context, movementColumns, y);
  if (!separateMovements.length) {
    context.doc.font('Helvetica').fontSize(8).fillColor('#263445').text('No separate return or other movement quantities were reported.', 32, y + 5, { width: context.contentWidth - 8 });
  } else {
    for (const row of separateMovements) {
      const values = [row.sku, row.nameEn || 'Unnamed item', formatQuantity(row.signedReturns), formatLkr(row.estimatedReturnsValue), formatQuantity(row.signedOtherMovements), formatLkr(row.estimatedOtherMovementValue)];
      if (y + measureTableRowHeight(context, movementColumns, values) > context.pageHeight - 50) y = startContinuationPage(context, movementColumns);
      y = drawTableRow(context, movementColumns, values, y, rowIndex++);
    }
  }
  return finishPdf(context);
}
