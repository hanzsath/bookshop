import ExcelJS from 'exceljs';
import type { ItemSalesSummary } from './item-sales-summary-service.js';

export interface ItemSummaryBusiness { name: string; tagline?: string | null; address?: string | null; phone?: string | null; email?: string | null }
const NAVY = 'FF26466D';
const ZERO_FORMAT = '#,##0;[Red]-#,##0;"—"';

function text(cell: ExcelJS.Cell, value: string): void { cell.value = value; cell.numFmt = '@'; }
function itemName(item: ItemSalesSummary['items'][number]): string { return item.nameEn || 'Unnamed item'; }

export async function renderItemSalesSummaryExcel(data: ItemSalesSummary, business: ItemSummaryBusiness): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = business.name;
  workbook.subject = 'Completed sale item quantities by company';
  workbook.created = new Date(data.generatedAt);
  const sheet = workbook.addWorksheet('Item Sales Summary', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const columnCount = data.companies.length + 3;
  if (columnCount > 16_384) throw Object.assign(new Error('Report exceeds Excel worksheet column limits.'), { status: 413 });
  for (let row = 1; row <= 4; row += 1) sheet.mergeCells(row, 1, row, columnCount);
  text(sheet.getCell(1, 1), business.name);
  sheet.getCell(1, 1).font = { name: 'Aptos Display', size: 17, bold: true, color: { argb: NAVY } };
  sheet.getRow(1).height = 28;
  text(sheet.getCell(2, 1), [business.tagline, business.address, business.phone, business.email].filter(Boolean).join(' · '));
  sheet.getCell(2, 1).font = { size: 9, color: { argb: 'FF64748B' } };
  text(sheet.getCell(3, 1), `ITEM SALES SUMMARY · ${data.period.label}${data.period.from ? ` · ${data.period.from} to ${data.period.to}` : ''}`);
  sheet.getCell(3, 1).font = { size: 12, bold: true, color: { argb: NAVY } };
  text(sheet.getCell(4, 1), `Generated: ${new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.generatedAt))} · Current data at generation time`);
  sheet.getCell(4, 1).font = { size: 9, color: { argb: 'FF64748B' } };

  const header = sheet.getRow(5);
  text(header.getCell(1), 'SKU');
  text(header.getCell(2), 'Item Name');
  data.companies.forEach((company, index) => text(header.getCell(index + 3), company.name));
  text(header.getCell(columnCount), 'Total');
  header.height = 42;
  header.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
  });
  data.items.forEach((item, rowIndex) => {
    const row = sheet.getRow(rowIndex + 6);
    text(row.getCell(1), item.sku ?? '—');
    text(row.getCell(2), itemName(item));
    data.companies.forEach((company, index) => {
      const cell = row.getCell(index + 3);
      cell.value = item.quantities[company.id] ?? 0;
      cell.numFmt = ZERO_FORMAT;
      cell.alignment = { horizontal: 'right' };
    });
    row.getCell(columnCount).value = item.total;
    row.getCell(columnCount).numFmt = ZERO_FORMAT;
    row.getCell(columnCount).font = { bold: true, color: { argb: 'FF17643D' } };
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowIndex % 2 ? 'FFF3F6FA' : 'FFFFFFFF' } };
      if (col === columnCount) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDF4EF' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFE7ECF2' } } };
      if (col >= 3) cell.alignment = { horizontal: 'right' };
    });
  });
  const totalRow = sheet.getRow(data.items.length + 6);
  text(totalRow.getCell(2), 'TOTAL');
  data.companies.forEach((company, index) => {
    totalRow.getCell(index + 3).value = company.quantity;
    totalRow.getCell(index + 3).numFmt = ZERO_FORMAT;
  });
  totalRow.getCell(columnCount).value = data.totals.grandTotal;
  totalRow.getCell(columnCount).numFmt = ZERO_FORMAT;
  totalRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, color: { argb: 'FF172B4D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F2' } };
    cell.border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } };
  });
  sheet.getColumn(1).width = 14;
  sheet.getColumn(2).width = 38;
  data.companies.forEach((company, index) => { sheet.getColumn(index + 3).width = Math.min(25, Math.max(13, company.name.length + 2)); });
  sheet.getColumn(columnCount).width = 15;
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: data.items.length + 5, column: columnCount } };
  sheet.pageSetup.printTitlesRow = '5:5';
  sheet.pageSetup.printArea = `A1:${sheet.getColumn(columnCount).letter}${data.items.length + 6}`;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
