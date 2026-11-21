import ExcelJS from 'exceljs';
import type { ItemSalesSummary } from './item-sales-summary-service.js';

export interface ItemSummaryBusiness {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

function text(cell: ExcelJS.Cell, value: string): void {
  // Assigning a string (rather than a formula object) keeps user text literal.
  cell.value = value;
  cell.numFmt = '@';
}

function itemLabel(item: ItemSalesSummary['items'][number]): string {
  const name = item.nameSi && item.nameEn && item.nameSi !== item.nameEn
    ? `${item.nameSi} / ${item.nameEn}`
    : item.nameEn || item.nameSi;
  return `${name} · ${item.sku}`;
}

export async function renderItemSalesSummaryExcel(
  data: ItemSalesSummary,
  business: ItemSummaryBusiness,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = business.name;
  workbook.subject = 'Completed sale item quantities by company';
  workbook.created = new Date(data.generatedAt);
  const sheet = workbook.addWorksheet('Item Sales Summary', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 5 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const columnCount = data.items.length + 2;
  for (const col of [1, 2, columnCount]) {
    if (col > 16_384) throw Object.assign(new Error('Report exceeds Excel worksheet column limits.'), { status: 413 });
  }
  sheet.mergeCells(1, 1, 1, columnCount);
  text(sheet.getCell(1, 1), business.name);
  sheet.getCell(1, 1).font = { name: 'Aptos Display', size: 17, bold: true, color: { argb: 'FF172B4D' } };
  sheet.getRow(1).height = 28;
  const contact = [business.tagline, business.address, business.phone, business.email].filter(Boolean).join(' · ');
  sheet.mergeCells(2, 1, 2, columnCount);
  text(sheet.getCell(2, 1), contact);
  sheet.getCell(2, 1).font = { size: 9, color: { argb: 'FF64748B' } };
  sheet.mergeCells(3, 1, 3, columnCount);
  text(sheet.getCell(3, 1), `Item Sales Summary · ${data.period.label}${data.period.from ? ` · ${data.period.from} to ${data.period.to}` : ''}`);
  sheet.getCell(3, 1).font = { size: 12, bold: true, color: { argb: 'FF172B4D' } };
  sheet.mergeCells(4, 1, 4, columnCount);
  text(sheet.getCell(4, 1), `Generated: ${new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.generatedAt))} · Independently calculated from current records`);
  sheet.getCell(4, 1).font = { size: 9, color: { argb: 'FF64748B' } };

  const header = sheet.getRow(5);
  text(header.getCell(1), 'Company');
  data.items.forEach((item, index) => text(header.getCell(index + 2), itemLabel(item)));
  text(header.getCell(columnCount), 'Total');
  header.height = Math.min(90, Math.max(42, ...data.items.map((item) => Math.ceil(itemLabel(item).length / 22) * 14 + 8)));
  header.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF284B77' } };
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
  });

  const duplicateNames = new Map<string, number>();
  for (const company of data.companies) duplicateNames.set(company.name, (duplicateNames.get(company.name) ?? 0) + 1);
  const companyById = new Map(data.companies.map((company) => [company.id, company]));
  data.rows.forEach((row, rowIndex) => {
    const company = companyById.get(row.companyId)!;
    const displayName = (duplicateNames.get(company.name) ?? 0) > 1 ? `${company.name} (${company.code})` : company.name;
    const excelRow = sheet.getRow(rowIndex + 6);
    text(excelRow.getCell(1), displayName);
    data.items.forEach((item, index) => {
      excelRow.getCell(index + 2).value = row.quantities[item.id] ?? 0;
      excelRow.getCell(index + 2).numFmt = '#,##0;[Red]-#,##0;0';
      excelRow.getCell(index + 2).alignment = { horizontal: 'right' };
    });
    excelRow.getCell(columnCount).value = row.total;
    excelRow.getCell(columnCount).numFmt = '#,##0;[Red]-#,##0;0';
    excelRow.getCell(columnCount).font = { bold: true };
    excelRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowIndex % 2 ? 'FFF8FAFC' : 'FFFFFFFF' } };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } };
    });
  });
  const totalRow = sheet.getRow(data.rows.length + 6);
  text(totalRow.getCell(1), 'Total');
  data.items.forEach((item, index) => {
    totalRow.getCell(index + 2).value = item.quantity;
    totalRow.getCell(index + 2).numFmt = '#,##0;[Red]-#,##0;0';
  });
  totalRow.getCell(columnCount).value = data.totals.grandTotal;
  totalRow.getCell(columnCount).numFmt = '#,##0;[Red]-#,##0;0';
  totalRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, color: { argb: 'FF172B4D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF6' } };
    cell.border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } };
  });

  sheet.getColumn(1).width = 28;
  data.items.forEach((item, index) => { sheet.getColumn(index + 2).width = Math.min(32, Math.max(15, itemLabel(item).length + 2)); });
  sheet.getColumn(columnCount).width = 14;
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: data.rows.length + 5, column: columnCount } };
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 5 }];
  sheet.pageSetup.printTitlesRow = '5:5';
  sheet.pageSetup.printArea = `A1:${sheet.getColumn(columnCount).letter}${data.rows.length + 6}`;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
