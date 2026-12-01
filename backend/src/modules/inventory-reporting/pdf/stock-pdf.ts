import type { calculateReports } from '../calculations.js';
import { drawSummary, drawTableHeader, drawTableRow, drawWarnings, finishPdf, formatQuantity, formatStockStatus, MAX_PDF_ROWS, measureTableRowHeight, PdfRenderError, startContinuationPage, startPdf, type PdfBranding, type PdfColumn } from './shared.js';

type StockReport = ReturnType<typeof calculateReports>['stock'];
const number = (value: number) => {
  if (!Number.isSafeInteger(value)) throw new PdfRenderError(422, 'PDF_INVALID_QUANTITY', 'A report total cannot be safely formatted.');
  return value;
};

export async function renderStockPdf(report: StockReport, branding: PdfBranding): Promise<Buffer> {
  if (report.items.length > MAX_PDF_ROWS) throw new PdfRenderError(413, 'PDF_TOO_MANY_ROWS', 'The stock report exceeds the supported row limit.');
  const context = startPdf({ title: 'Inventory Stock Report', metadata: report.metadata, branding });
  const summary = report.summary;
  let y = drawSummary(context, [
    ['Total items', formatQuantity(summary.totalItems)], ['Active items', formatQuantity(summary.activeItems)], ['Inactive items', formatQuantity(summary.inactiveItems)], ['Total added stock', formatQuantity(summary.totalAddedStock)],
    ['Positive stock units', formatQuantity(summary.positiveStockUnits)], ['Negative stock deficit', formatQuantity(summary.negativeStockDeficit)], ['Net available stock', formatQuantity(summary.netAvailableStock)], ['Missing inventory', formatQuantity(summary.missingInventoryCount)],
    ['Normal', formatQuantity(summary.statusCounts.NORMAL)], ['Low stock', formatQuantity(summary.statusCounts.LOW_STOCK)], ['Out of stock', formatQuantity(summary.statusCounts.OUT_OF_STOCK)], ['Negative stock', formatQuantity(summary.statusCounts.NEGATIVE_STOCK)],
  ], context.bodyY);
  y = drawWarnings(context, report.metadata.dataQualityWarnings, y);
  const columns: PdfColumn[] = [
    { key: 'sku', label: 'Item No. / SKU', width: 78, wrap: false },
    { key: 'name', label: 'Item Name — English', width: 395 },
    { key: 'added', label: 'Total Added Stock', width: 105, align: 'right', wrap: false },
    { key: 'available', label: 'Available Stock', width: 105, align: 'right', wrap: false },
    { key: 'status', label: 'Stock Status', width: context.contentWidth - 683 },
  ];
  y = drawTableHeader(context, columns, y);
  let rowIndex = 0;
  for (const row of report.items) {
    const status = formatStockStatus(row.status);
    const displayStatus = row.isActive ? status : `INACTIVE · ${status}`;
    const values = [row.sku, row.nameEn || 'Unnamed item', formatQuantity(row.totalAddedStock), formatQuantity(row.availableStock), displayStatus];
    if (y + measureTableRowHeight(context, columns, values) > context.pageHeight - 50) y = startContinuationPage(context, columns);
    y = drawTableRow(context, columns, values, y, rowIndex++);
  }
  const totalAvailable = summary.netAvailableStock === null ? 'Unknown' : formatQuantity(number(summary.netAvailableStock));
  const totalValues = ['TOTAL', `${summary.totalItems} items`, formatQuantity(summary.totalAddedStock), totalAvailable, ''];
  if (y + measureTableRowHeight(context, columns, totalValues, { bold: true, labelRow: true }) > context.pageHeight - 50) y = startContinuationPage(context, columns);
  drawTableRow(context, columns, totalValues, y, rowIndex, { bold: true, labelRow: true });
  return finishPdf(context);
}
