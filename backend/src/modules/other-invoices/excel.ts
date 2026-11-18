import ExcelJS from 'exceljs';
import { getOtherInvoiceDocumentData } from './export-data.js';
import {
  decimal,
  hasBankDetails,
  hasDiscount,
  invoiceTableHeaders,
  marketPriceDifference,
  type OtherInvoiceDocumentData,
} from './document-data.js';

const COLORS = {
  primary: 'FF4F6BED',
  heading: 'FF172B4D',
  muted: 'FF52627A',
  border: 'FFDCE3EF',
  surface: 'FFF5F8FF',
  stripe: 'FFF8FAFC',
  white: 'FFFFFFFF',
} as const;

const CURRENCY_FORMAT = '"Rs. "#,##0.00;[Red]-"Rs. "#,##0.00';

function safeInvoiceNumber(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '_');
}

function toNumber(value: unknown): number {
  return Number(value);
}

function styleSection(row: ExcelJS.Row, lastColumn: number): void {
  row.height = 21;
  for (let column = 1; column <= lastColumn; column += 1) {
    const cell = row.getCell(column);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.surface } };
    cell.font = { bold: true, color: { argb: COLORS.heading } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  }
}

function applyBorder(row: ExcelJS.Row, columnCount: number): void {
  for (let column = 1; column <= columnCount; column += 1) {
    row.getCell(column).border = {
      top: { style: 'thin', color: { argb: COLORS.border } },
      left: { style: 'thin', color: { argb: COLORS.border } },
      bottom: { style: 'thin', color: { argb: COLORS.border } },
      right: { style: 'thin', color: { argb: COLORS.border } },
    };
  }
}

function writeText(cell: ExcelJS.Cell, value: string): ExcelJS.Cell {
  // Assigning a primitive string (rather than a formula object) keeps user text literal.
  cell.value = value;
  cell.numFmt = '@';
  cell.alignment = { vertical: 'middle', wrapText: true };
  return cell;
}

function writeMerged(
  worksheet: ExcelJS.Worksheet,
  row: number,
  firstColumn: number,
  lastColumn: number,
  value: string,
  options: Partial<ExcelJS.Alignment> = {},
): ExcelJS.Cell {
  worksheet.mergeCells(row, firstColumn, row, lastColumn);
  const cell = writeText(worksheet.getCell(row, firstColumn), value);
  cell.alignment = { vertical: 'middle', wrapText: true, ...options };
  return cell;
}

function estimateWrappedLines(value: string, width: number): number {
  return Math.max(1, ...value.split('\n').map((line) => Math.ceil(line.length / Math.max(1, width * 1.15))));
}

export async function renderOtherInvoiceExcel(
  data: OtherInvoiceDocumentData,
  includeMarketPrice: boolean,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = data.invoice.businessName;
  workbook.created = new Date();
  const worksheet = workbook.addWorksheet('Invoice', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
      horizontalDpi: 300,
      verticalDpi: 300,
    },
    properties: { defaultRowHeight: 19 },
  });
  const headers = invoiceTableHeaders(includeMarketPrice);
  const columnCount = headers.length;
  const widths = includeMarketPrice
    ? [14, 22, 22, 10, 14, 15, 16]
    : [15, 25, 25, 11, 17, 18];
  worksheet.columns = widths.map((width) => ({ width }));
  worksheet.headerFooter.oddFooter = '&L&F&CPage &P of &N&RInvoice';

  worksheet.mergeCells(1, 1, 1, columnCount);
  const title = worksheet.getCell(1, 1);
  writeText(title, 'INVOICE');
  title.font = { name: 'Aptos Display', size: 18, bold: true, color: { argb: COLORS.primary } };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(1).height = 31;

  if (data.logo) {
    const imageId = workbook.addImage({
      base64: data.logo.buffer.toString('base64'),
      extension: data.logo.mimeType === 'image/jpeg' ? 'jpeg' : 'png',
    });
    worksheet.addImage(imageId, 'A2:B6');
  }

  const businessLines = [
    data.invoice.businessName,
    data.invoice.businessAddress,
    data.invoice.businessPhone,
    data.invoice.businessEmail,
  ].filter((value): value is string => Boolean(value?.trim()));
  businessLines.forEach((value, index) => {
    const rowIndex = index + 3;
    const cell = writeMerged(worksheet, rowIndex, 3, columnCount, value);
    cell.font = index === 0
      ? { name: 'Aptos Display', bold: true, size: 14, color: { argb: COLORS.heading } }
      : { name: 'Aptos', size: 9, color: { argb: COLORS.muted } };
    worksheet.getRow(rowIndex).height = Math.max(
      index === 0 ? 23 : 17,
      estimateWrappedLines(value, 55) * (index === 0 ? 17 : 14),
    );
  });

  const detailStart = 8;
  const splitColumn = Math.ceil(columnCount / 2);
  const rightStart = splitColumn + 1;
  const leftDetails = [
    ['Outlet Name', data.invoice.customerName || 'Walk-in customer'],
    ['Outlet Address', data.invoice.outletAddress],
    ['Customer Phone', data.invoice.customerPhone],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const rightDetails: Array<[string, string]> = [
    ['Invoice Number', data.invoice.invoiceNumber],
    ['Invoice Date', data.invoice.invoiceDate.toISOString().slice(0, 10)],
  ];

  writeMerged(worksheet, detailStart, 1, splitColumn, 'CUSTOMER / OUTLET')
    .font = { bold: true, size: 9, color: { argb: COLORS.heading } };
  writeMerged(worksheet, detailStart, rightStart, columnCount, 'INVOICE DETAILS')
    .font = { bold: true, size: 9, color: { argb: COLORS.heading } };
  styleSection(worksheet.getRow(detailStart), columnCount);
  const detailRows = Math.max(leftDetails.length, rightDetails.length);
  for (let index = 0; index < detailRows; index += 1) {
    const rowNumber = detailStart + index + 1;
    const left = leftDetails[index];
    const right = rightDetails[index];
    if (left) {
      writeMerged(worksheet, rowNumber, 1, splitColumn, `${left[0]}: ${left[1]}`)
        .font = { size: 9, color: { argb: COLORS.heading } };
    }
    if (right) {
      if (right[0] === 'Invoice Date') {
        writeText(worksheet.getCell(rowNumber, rightStart), 'Invoice Date:')
          .font = { size: 9, color: { argb: COLORS.muted } };
        worksheet.mergeCells(rowNumber, rightStart + 1, rowNumber, columnCount);
        const value = worksheet.getCell(rowNumber, rightStart + 1);
        value.value = data.invoice.invoiceDate;
        value.numFmt = 'dd mmm yyyy';
        value.alignment = { vertical: 'middle' };
        value.font = { size: 9, color: { argb: COLORS.heading } };
      } else {
        writeMerged(worksheet, rowNumber, rightStart, columnCount, right[1]);
      }
    }
    worksheet.getRow(rowNumber).height = 22;
  }

  const tableHeaderRow = detailStart + detailRows + 3;
  const header = worksheet.getRow(tableHeaderRow);
  header.values = headers;
  header.height = 31;
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.heading } };
    cell.font = { name: 'Aptos', bold: true, size: 9, color: { argb: COLORS.white } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  applyBorder(header, columnCount);

  data.invoice.items.forEach((line, index) => {
    const rowNumber = tableHeaderRow + index + 1;
    const values: Array<string | number> = [
      line.skuSnapshot,
      line.nameEnSnapshot,
      line.nameSiSnapshot,
      line.quantity,
    ];
    if (includeMarketPrice) {
      values.push(line.marketPriceSnapshot === null ? '—' : toNumber(line.marketPriceSnapshot));
    }
    values.push(toNumber(line.unitSellingPrice), toNumber(line.lineTotal));
    const row = worksheet.getRow(rowNumber);
    row.values = values;
    const englishWidth = widths[1];
    const sinhalaWidth = widths[2];
    row.height = Math.max(
      30,
      Math.max(
        estimateWrappedLines(line.nameEnSnapshot, englishWidth),
        estimateWrappedLines(line.nameSiSnapshot, sinhalaWidth),
      ) * 16 + 8,
    );
    row.eachCell((cell, column) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: index % 2 === 0 ? COLORS.stripe : COLORS.white },
      };
      cell.font = {
        name: column === 3 ? 'Noto Sans Sinhala' : 'Aptos',
        size: 9,
        color: { argb: COLORS.heading },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: column <= 3 ? 'left' : 'right',
        wrapText: column === 1 || column === 2 || column === 3,
      };
      if (typeof cell.value === 'string') cell.numFmt = '@';
      if (typeof cell.value === 'number') {
        cell.numFmt = column === 4 ? '#,##0' : CURRENCY_FORMAT;
      }
    });
    applyBorder(row, columnCount);
  });

  const lastItemRow = Math.max(tableHeaderRow, tableHeaderRow + data.invoice.items.length);
  const lastColumnLetter = worksheet.getColumn(columnCount).letter;
  worksheet.autoFilter = {
    from: { row: tableHeaderRow, column: 1 },
    to: { row: lastItemRow, column: columnCount },
  };
  worksheet.views = [{
    state: 'frozen',
    ySplit: tableHeaderRow,
    topLeftCell: `A${tableHeaderRow + 1}`,
    showGridLines: false,
    zoomScale: 85,
  }];

  let nextRow = tableHeaderRow + data.invoice.items.length + 2;
  const totals: Array<{ label: string; value: number; prominent?: boolean }> = [
    { label: 'Subtotal', value: toNumber(data.invoice.subtotal) },
  ];
  if (hasDiscount(data)) {
    totals.push({
      label: `Discount (${decimal(data.invoice.discountPercent).toFixed(2)}%)`,
      value: -toNumber(data.invoice.discountAmount),
    });
  }
  if (decimal(data.invoice.packingCharge).gt(0)) {
    totals.push({ label: 'Packing charge', value: toNumber(data.invoice.packingCharge) });
  }
  if (includeMarketPrice) {
    const difference = marketPriceDifference(data);
    if (difference) totals.push({ label: 'Market price difference', value: difference.toNumber() });
  }
  totals.push({ label: 'Grand total', value: toNumber(data.invoice.grandTotal), prominent: true });

  const totalsStart = Math.max(1, columnCount - 2);
  for (const total of totals) {
    worksheet.mergeCells(nextRow, totalsStart, nextRow, columnCount - 1);
    const label = worksheet.getCell(nextRow, totalsStart);
    const value = worksheet.getCell(nextRow, columnCount);
    writeText(label, total.label);
    value.value = total.value;
    label.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    value.alignment = { horizontal: 'right', vertical: 'middle' };
    label.font = value.font = {
      bold: Boolean(total.prominent),
      size: total.prominent ? 12 : 9,
      color: { argb: total.prominent ? COLORS.heading : COLORS.muted },
    };
    value.numFmt = CURRENCY_FORMAT;
    if (total.prominent) {
      label.fill = value.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF0FF' } };
      label.border = value.border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } };
    }
    worksheet.getRow(nextRow).height = Math.max(total.prominent ? 26 : 20, estimateWrappedLines(total.label, 36) * 15);
    nextRow += 1;
  }
  if (includeMarketPrice && marketPriceDifference(data)) {
    worksheet.mergeCells(nextRow, totalsStart, nextRow, columnCount);
    const note = writeText(
      worksheet.getCell(nextRow, totalsStart),
      'Market-price comparison only; this is not accounting profit.',
    );
    note.font = { italic: true, size: 8, color: { argb: COLORS.muted } };
    note.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    nextRow += 1;
  }
  nextRow += 1;

  if (hasBankDetails(data)) {
    const heading = writeMerged(worksheet, nextRow, 1, columnCount, 'BANK DETAILS');
    heading.font = { bold: true, size: 9, color: { argb: COLORS.heading } };
    styleSection(worksheet.getRow(nextRow), columnCount);
    nextRow += 1;
    const rows: Array<[string, string]> = [
      ['Bank Name', data.bank.bankName],
      ['Account Holder', data.bank.accountHolderName],
      ['Account Number', data.bank.accountNumber],
      ['Branch', data.bank.branch],
    ].filter((row): row is [string, string] => Boolean(row[1]?.trim()));
    for (const [label, value] of rows) {
      writeMerged(worksheet, nextRow, 1, columnCount, `${label}: ${value}`)
        .font = { size: 9, color: { argb: COLORS.heading } };
      worksheet.getRow(nextRow).height = Math.max(19, estimateWrappedLines(`${label}: ${value}`, 90) * 15);
      nextRow += 1;
    }
    nextRow += 1;
  }

  const signatureStart = nextRow;
  const half = Math.floor(columnCount / 2);
  const sealStart = half + 1;
  const signature = writeMerged(worksheet, signatureStart, 1, half, '');
  const seal = writeMerged(worksheet, signatureStart, sealStart, columnCount, '');
  signature.border = { bottom: { style: 'thin', color: { argb: 'FF94A3B8' } } };
  seal.border = { bottom: { style: 'thin', color: { argb: 'FF94A3B8' } } };
  worksheet.getRow(signatureStart).height = 55;
  const signatureLabels = worksheet.getRow(signatureStart + 1);
  writeMerged(worksheet, signatureStart + 1, 1, half, 'Signature', { horizontal: 'center' })
    .font = { size: 9, color: { argb: COLORS.muted } };
  writeMerged(worksheet, signatureStart + 1, sealStart, columnCount, 'Company Seal', {
    horizontal: 'center',
  }).font = { size: 9, color: { argb: COLORS.muted } };
  signatureLabels.height = 18;

  worksheet.pageSetup.printArea = `A1:${lastColumnLetter}${signatureStart + 1}`;
  worksheet.pageSetup.printTitlesRow = `${tableHeaderRow}:${tableHeaderRow}`;
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function buildOtherInvoiceExcel(
  invoiceId: string,
  includeMarketPrice = false,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const data = await getOtherInvoiceDocumentData(invoiceId);
  if (!data) return null;

  return {
    buffer: await renderOtherInvoiceExcel(data, includeMarketPrice),
    filename: `${safeInvoiceNumber(data.invoice.invoiceNumber)}.xlsx`,
  };
}
