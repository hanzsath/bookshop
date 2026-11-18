import ExcelJS from 'exceljs';
import { Prisma } from '@prisma/client';
import type { Writable } from 'node:stream';

const COLORS = {
  primary: 'FF4F6BED',
  heading: 'FF172B4D',
  muted: 'FF52627A',
  border: 'FFDCE3EF',
  surface: 'FFF5F8FF',
  stripe: 'FFF8FAFC',
  white: 'FFFFFFFF',
  success: 'FFDCFCE7',
  danger: 'FFFEE2E2',
} as const;

const CURRENCY_FORMAT = '"Rs. "#,##0.00;[Red]-"Rs. "#,##0.00';
const DATE_FORMAT = 'dd mmm yyyy';
const META_ROW = 6;

export interface BulkInvoiceSummary {
  invoiceNumber: string;
  invoiceDate: Date;
  status: string;
  customerName: string | null;
  subtotal: Prisma.Decimal | string;
  discountPercent: Prisma.Decimal | string;
  discountAmount: Prisma.Decimal | string;
  packingCharge: Prisma.Decimal | string;
  grandTotal: Prisma.Decimal | string;
}

export interface BulkInvoiceLine {
  invoiceNumber: string;
  invoiceDate: Date;
  status: string;
  skuSnapshot: string;
  nameEnSnapshot: string;
  nameSiSnapshot: string;
  quantity: number;
  unitSellingPrice: Prisma.Decimal | string;
  lineTotal: Prisma.Decimal | string;
}

export interface BulkInvoiceWorkbookInput {
  from: string;
  to: string;
  statusFilter: string;
  includeVoided: boolean;
  generatedAt: Date;
  invoices: AsyncIterable<BulkInvoiceSummary>;
  lines: AsyncIterable<BulkInvoiceLine>;
}

function amount(value: Prisma.Decimal | string): number {
  return Number(value);
}

function wrappedLines(value: string, columnWidth: number): number {
  return Math.max(1, ...value.split('\n').map((line) => Math.ceil(line.length / columnWidth)));
}

function writeLiteral(cell: ExcelJS.Cell, value: string): void {
  cell.value = value;
  cell.numFmt = '@';
}

function styleHeadingRow(row: ExcelJS.Row, count: number): void {
  row.height = 31;
  for (let column = 1; column <= count; column += 1) {
    const cell = row.getCell(column);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.heading } };
    cell.font = { name: 'Aptos', bold: true, size: 9, color: { argb: COLORS.white } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: COLORS.border } },
      left: { style: 'thin', color: { argb: COLORS.border } },
      bottom: { style: 'thin', color: { argb: COLORS.border } },
      right: { style: 'thin', color: { argb: COLORS.border } },
    };
  }
}

function addReportPreamble(
  sheet: ExcelJS.Worksheet,
  columnCount: number,
  title: string,
  input: BulkInvoiceWorkbookInput,
): void {
  sheet.mergeCells(1, 1, 1, columnCount);
  const heading = sheet.getCell(1, 1);
  writeLiteral(heading, title);
  heading.font = { name: 'Aptos Display', size: 17, bold: true, color: { argb: COLORS.primary } };
  heading.alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 30;

  for (const [rowIndex, label, value] of [
    [2, 'Date range', `${input.from} to ${input.to}`],
    [3, 'Status filter', input.statusFilter],
    [4, 'Voided invoices', input.includeVoided ? 'Included' : 'Excluded'],
  ] as const) {
    writeLiteral(sheet.getCell(rowIndex, 1), label);
    sheet.getCell(rowIndex, 1).font = { bold: true, size: 9, color: { argb: COLORS.muted } };
    sheet.mergeCells(rowIndex, 2, rowIndex, columnCount);
    writeLiteral(sheet.getCell(rowIndex, 2), value);
    sheet.getCell(rowIndex, 2).font = { size: 9, color: { argb: COLORS.heading } };
    sheet.getRow(rowIndex).height = 19;
  }

  writeLiteral(sheet.getCell(5, 1), 'Generated at');
  sheet.getCell(5, 1).font = { bold: true, size: 9, color: { argb: COLORS.muted } };
  sheet.mergeCells(5, 2, 5, columnCount);
  const generatedAt = sheet.getCell(5, 2);
  generatedAt.value = input.generatedAt;
  generatedAt.numFmt = 'dd mmm yyyy hh:mm';
  generatedAt.font = { size: 9, color: { argb: COLORS.heading } };
  sheet.getRow(5).height = 19;
}

function addStatusCell(cell: ExcelJS.Cell, status: string): void {
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: status === 'void' ? COLORS.danger : COLORS.success },
  };
  cell.font = { bold: true, size: 9, color: { argb: COLORS.heading } };
}

function setupSheet(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  name: string,
  title: string,
  headers: string[],
  widths: number[],
  input: BulkInvoiceWorkbookInput,
): ReturnType<ExcelJS.stream.xlsx.WorkbookWriter['addWorksheet']> {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: META_ROW, topLeftCell: `A${META_ROW + 1}`, showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: `${META_ROW}:${META_ROW}`,
      margins: { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    },
  });
  sheet.columns = widths.map((width) => ({ width }));
  sheet.headerFooter.oddFooter = '&LBookshop Management&CPage &P of &N';
  addReportPreamble(sheet, headers.length, title, input);
  const header = sheet.getRow(META_ROW);
  header.values = headers;
  styleHeadingRow(header, headers.length);
  sheet.autoFilter = {
    from: { row: META_ROW, column: 1 },
    to: { row: META_ROW, column: headers.length },
  };
  return sheet;
}

export async function writeOtherInvoiceBulkWorkbook(
  output: Writable,
  input: BulkInvoiceWorkbookInput,
): Promise<void> {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: output,
    useStyles: true,
    useSharedStrings: false,
  });
  workbook.creator = 'Bookshop Management';
  workbook.created = input.generatedAt;

  const summaryHeaders = [
    'Invoice number', 'Invoice date', 'Status', 'Customer / outlet', 'Subtotal',
    'Discount %', 'Discount amount', 'Packing charge', 'Grand total',
  ];
  const summarySheet = setupSheet(
    workbook,
    'Invoice Summary',
    'Other Invoice Summary Report',
    summaryHeaders,
    [21, 15, 14, 30, 17, 13, 18, 18, 18],
    input,
  );
  const lineHeaders = [
    'Invoice number', 'Invoice date', 'Status', 'SKU', 'Item name (EN)',
    'Item name (SI)', 'Quantity', 'Unit selling price', 'Saved line total',
  ];
  const lineSheet = setupSheet(
    workbook,
    'Invoice Lines',
    'Other Invoice Line Details',
    lineHeaders,
    [21, 15, 14, 17, 30, 30, 12, 19, 19],
    input,
  );

  let summaryCount = 0;
  const activeTotals = {
    count: 0,
    subtotal: new Prisma.Decimal(0),
    discountAmount: new Prisma.Decimal(0),
    packingCharge: new Prisma.Decimal(0),
    grandTotal: new Prisma.Decimal(0),
  };
  const voidTotals = {
    count: 0,
    subtotal: new Prisma.Decimal(0),
    discountAmount: new Prisma.Decimal(0),
    packingCharge: new Prisma.Decimal(0),
    grandTotal: new Prisma.Decimal(0),
  };
  let rowIndex = META_ROW;

  for await (const invoice of input.invoices) {
    rowIndex += 1;
    summaryCount += 1;
    const isVoid = invoice.status === 'void';
    const totals = isVoid ? voidTotals : activeTotals;
    totals.count += 1;
    totals.subtotal = totals.subtotal.plus(invoice.subtotal);
    totals.discountAmount = totals.discountAmount.plus(invoice.discountAmount);
    totals.packingCharge = totals.packingCharge.plus(invoice.packingCharge);
    totals.grandTotal = totals.grandTotal.plus(invoice.grandTotal);

    const row = summarySheet.addRow([
      invoice.invoiceNumber,
      invoice.invoiceDate,
      invoice.status,
      invoice.customerName ?? '',
      amount(invoice.subtotal),
      amount(invoice.discountPercent),
      amount(invoice.discountAmount),
      amount(invoice.packingCharge),
      amount(invoice.grandTotal),
    ]);
    row.height = Math.max(22, wrappedLines(invoice.customerName ?? '', 30) * 15 + 7);
    row.eachCell((cell, column) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowIndex % 2 ? COLORS.stripe : COLORS.white } };
      cell.font = { name: 'Aptos', size: 9, color: { argb: COLORS.heading } };
      cell.alignment = { vertical: 'middle', horizontal: column <= 4 ? 'left' : 'right', wrapText: column === 4 };
      if (column === 2) cell.numFmt = DATE_FORMAT;
      if (column === 6) cell.numFmt = '0.00"%"';
      if (column >= 5 && column !== 6) cell.numFmt = CURRENCY_FORMAT;
    });
    addStatusCell(row.getCell(3), invoice.status);
    row.commit();
  }

  const summaryLastDataRow = META_ROW + summaryCount;
  summarySheet.autoFilter = {
    from: { row: META_ROW, column: 1 },
    to: { row: Math.max(META_ROW, summaryLastDataRow), column: summaryHeaders.length },
  };
  const totalsTitle = summarySheet.addRow(['Status reconciliation']);
  summarySheet.mergeCells(totalsTitle.number, 1, totalsTitle.number, summaryHeaders.length);
  totalsTitle.getCell(1).font = { bold: true, size: 10, color: { argb: COLORS.heading } };
  totalsTitle.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.surface } };
  totalsTitle.commit();

  for (const [label, totals, color] of [
    ['Completed totals (voids excluded from revenue)', activeTotals, COLORS.success],
    ['Voided totals (historical only; not revenue)', voidTotals, COLORS.danger],
  ] as const) {
    const row = summarySheet.addRow([
      `${label} — ${totals.count} invoices`,
      null,
      null,
      null,
      totals.subtotal.toNumber(),
      null,
      totals.discountAmount.toNumber(),
      totals.packingCharge.toNumber(),
      totals.grandTotal.toNumber(),
    ]);
    summarySheet.mergeCells(row.number, 1, row.number, 4);
    row.height = 26;
    row.getCell(1).font = { bold: true, size: 9, color: { argb: COLORS.heading } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    for (const column of [5, 7, 8, 9]) {
      row.getCell(column).numFmt = CURRENCY_FORMAT;
      row.getCell(column).font = { bold: true, size: 9, color: { argb: COLORS.heading } };
      row.getCell(column).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    }
    row.commit();
  }

  let lineIndex = META_ROW;
  for await (const line of input.lines) {
    lineIndex += 1;
    const row = lineSheet.addRow([
      line.invoiceNumber,
      line.invoiceDate,
      line.status,
      line.skuSnapshot,
      line.nameEnSnapshot,
      line.nameSiSnapshot,
      line.quantity,
      amount(line.unitSellingPrice),
      amount(line.lineTotal),
    ]);
    row.height = Math.max(
      24,
      Math.max(wrappedLines(line.nameEnSnapshot, 30), wrappedLines(line.nameSiSnapshot, 30)) * 15 + 8,
    );
    row.eachCell((cell, column) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: lineIndex % 2 ? COLORS.stripe : COLORS.white } };
      cell.font = { name: column === 6 ? 'Noto Sans Sinhala' : 'Aptos', size: 9, color: { argb: COLORS.heading } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: column <= 6 ? 'left' : 'right',
        wrapText: column === 4 || column === 5 || column === 6,
      };
      if (column === 2) cell.numFmt = DATE_FORMAT;
      if (column === 8 || column === 9) cell.numFmt = CURRENCY_FORMAT;
      if (typeof cell.value === 'string') cell.numFmt = '@';
    });
    addStatusCell(row.getCell(3), line.status);
    row.commit();
  }

  lineSheet.autoFilter = {
    from: { row: META_ROW, column: 1 },
    to: { row: Math.max(META_ROW, lineIndex), column: lineHeaders.length },
  };
  summarySheet.commit();
  lineSheet.commit();
  await workbook.commit();
}
