import type { calculateReports } from '../calculations.js';
import { drawSummary, drawTableHeader, drawTableRow, drawWarnings, finishPdf, formatColomboTimestamp, formatQuantity, MAX_PDF_ROWS, measureTableRowHeight, PdfRenderError, startContinuationPage, startPdf, type PdfBranding, type PdfColumn } from './shared.js';

type AdditionReport = ReturnType<typeof calculateReports>['additions'];

export function stockAdditionPdfColumns(contentWidth: number): PdfColumn[] {
  return [
    { key: 'sku', label: 'Item No. / SKU', width: 72, wrap: false },
    { key: 'name', label: 'Item Name — English', width: 235 },
    { key: 'type', label: 'Movement Type', width: 115 },
    { key: 'quantity', label: 'Quantity Added', width: 92, align: 'right', wrap: false },
    { key: 'date', label: 'Date and Time (Asia/Colombo)', width: 160, wrap: false },
    { key: 'actor', label: 'Added By', width: contentWidth - 674, wrap: true },
  ];
}

export async function renderAdditionsPdf(report: AdditionReport, branding: PdfBranding): Promise<Buffer> {
  if (report.summary.eventCount > MAX_PDF_ROWS || report.events.length > MAX_PDF_ROWS) {
    throw new PdfRenderError(413, 'ADDITION_HISTORY_TOO_LARGE', 'The all-time stock addition history exceeds the supported complete-report limit.');
  }
  if (report.summary.eventCount !== report.events.length || report.summary.returnedEventCount !== report.events.length) {
    throw new PdfRenderError(422, 'ADDITION_HISTORY_INCOMPLETE', 'The all-time stock addition data is incomplete; no partial PDF was generated.');
  }
  const context = startPdf({ title: 'Stock Addition History', metadata: report.metadata, branding });
  let y = drawSummary(context, [
    ['Reporting period', 'All Time'], ['Addition events', formatQuantity(report.summary.eventCount)], ['Opening stock', formatQuantity(report.summary.openingStockQuantity)], ['Purchased stock', formatQuantity(report.summary.purchaseQuantity)],
    ['Total added stock', formatQuantity(report.summary.totalQuantity)], ['Scope', 'All items'],
  ], context.bodyY);
  y = drawWarnings(context, report.metadata.dataQualityWarnings, y);
  const columns = stockAdditionPdfColumns(context.contentWidth);
  y = drawTableHeader(context, columns, y);
  const grouped = new Map<string, typeof report.events>();
  for (const event of report.events) {
    const rows = grouped.get(event.localDate) ?? [];
    rows.push(event);
    grouped.set(event.localDate, rows);
  }
  const subtotalEvents = report.days.reduce((sum, day) => sum + day.eventCount, 0);
  const subtotalQuantity = report.days.reduce((sum, day) => sum + day.totalQuantity, 0);
  const subtotalOpening = report.days.reduce((sum, day) => sum + day.openingStockQuantity, 0);
  const subtotalPurchase = report.days.reduce((sum, day) => sum + day.purchaseQuantity, 0);
  const dayByDate = new Map(report.days.map((day) => [day.date, day]));
  const quantitiesSafe = [subtotalQuantity, subtotalOpening, subtotalPurchase].every(Number.isSafeInteger);
  if (!quantitiesSafe || subtotalEvents !== report.summary.eventCount || subtotalQuantity !== report.summary.totalQuantity || subtotalOpening !== report.summary.openingStockQuantity || subtotalPurchase !== report.summary.purchaseQuantity || report.days.length !== grouped.size || report.days.some((day) => (grouped.get(day.date)?.length ?? 0) !== day.eventCount)) {
    throw new PdfRenderError(422, 'ADDITION_HISTORY_INCONSISTENT', 'Daily additions do not reconcile to the complete all-time history.');
  }
  let rowIndex = 0;
  const dates = report.days.map((day) => day.date);
  for (const date of dates) {
    const rows = grouped.get(date) ?? [];
    for (const event of rows) {
      const values = [event.sku ?? 'Unknown', event.nameEn || 'Unknown item', event.movementType === 'OPENING_STOCK' ? 'Opening stock' : 'Purchase', formatQuantity(event.quantity), formatColomboTimestamp(event.createdAt), event.actorDisplay ?? 'Unavailable'];
      if (y + measureTableRowHeight(context, columns, values) > context.pageHeight - 50) y = startContinuationPage(context, columns);
      y = drawTableRow(context, columns, values, y, rowIndex++);
    }
    const day = dayByDate.get(date);
    if (!day) continue;
    const subtotal = ['', `Daily subtotal · ${date}`, `Opening ${formatQuantity(day.openingStockQuantity)} / Purchases ${formatQuantity(day.purchaseQuantity)}`, formatQuantity(day.totalQuantity), `${day.eventCount} events`, ''];
    if (y + measureTableRowHeight(context, columns, subtotal, { bold: true, labelRow: true }) > context.pageHeight - 50) y = startContinuationPage(context, columns);
    y = drawTableRow(context, columns, subtotal, y, rowIndex++, { bold: true, labelRow: true });
  }
  if (!report.events.length) {
    const empty = ['', 'No qualifying opening-stock or purchase movements.', '', '0', '', ''];
    if (y + measureTableRowHeight(context, columns, empty) > context.pageHeight - 50) y = startContinuationPage(context, columns);
    y = drawTableRow(context, columns, empty, y, rowIndex++);
  }
  const total = ['TOTAL', `${report.summary.eventCount} events`, `Opening ${formatQuantity(report.summary.openingStockQuantity)} / Purchases ${formatQuantity(report.summary.purchaseQuantity)}`, formatQuantity(report.summary.totalQuantity), 'All Time', ''];
  if (y + measureTableRowHeight(context, columns, total, { bold: true, labelRow: true }) > context.pageHeight - 50) y = startContinuationPage(context, columns);
  drawTableRow(context, columns, total, y, rowIndex, { bold: true, labelRow: true });
  return finishPdf(context);
}
