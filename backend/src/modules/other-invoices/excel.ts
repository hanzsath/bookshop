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
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF0F8' } };
    cell.font = { bold: true, color: { argb: 'FF334155' } };
    cell.alignment = { vertical: 'middle' };
  }
}

function applyBorder(row: ExcelJS.Row, columnCount: number): void {
  for (let column = 1; column <= columnCount; column += 1) {
    row.getCell(column).border = {
      top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
  }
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
  const cell = worksheet.getCell(row, firstColumn);
  cell.value = value;
  cell.alignment = { vertical: 'middle', wrapText: true, ...options };
  return cell;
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
    properties: { defaultRowHeight: 18 },
  });
  const headers = invoiceTableHeaders(includeMarketPrice);
  const columnCount = headers.length;
  const splitColumn = Math.ceil(columnCount / 2);
  const rightStart = splitColumn + 1;
  worksheet.columns = [
    { width: 16 },
    { width: 38 },
    { width: 17 },
    ...(includeMarketPrice ? [{ width: 17 }] : []),
    { width: 17 },
    { width: 19 },
  ];
  worksheet.views = [{ state: 'normal', showGridLines: false }];
  worksheet.headerFooter.oddFooter = '&CPage &P of &N';

  worksheet.mergeCells(1, 1, 1, columnCount);
  const title = worksheet.getCell(1, 1);
  title.value = 'INVOICE';
  title.font = { name: 'Arial', size: 18, bold: true, color: { argb: 'FF0F172A' } };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(1).height = 30;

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
      ? { bold: true, size: 14, color: { argb: 'FF0F172A' } }
      : { size: 9, color: { argb: 'FF475569' } };
    worksheet.getRow(rowIndex).height = index === 0
      ? Math.max(23, Math.ceil(value.length / 65) * 17)
      : Math.max(17, Math.ceil(value.length / 65) * 14);
  });

  const detailStart = 8;
  const leftEnd = Math.min(splitColumn, columnCount);
  const rightEnd = columnCount;
  const leftDetails = [
    ['Outlet Name', data.invoice.customerName || 'Walk-in customer'],
    ['Outlet Address', data.invoice.outletAddress],
    ['Customer Phone', data.invoice.customerPhone],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const rightDetails = [
    ['Invoice Number', data.invoice.invoiceNumber],
    ['Invoice Date', data.invoice.invoiceDate.toISOString().slice(0, 10)],
  ];

  writeMerged(worksheet, detailStart, 1, leftEnd, 'CUSTOMER / OUTLET', { horizontal: 'left' })
    .font = { bold: true, size: 9, color: { argb: 'FF334155' } };
  writeMerged(worksheet, detailStart, rightStart, rightEnd, 'INVOICE DETAILS', { horizontal: 'left' })
    .font = { bold: true, size: 9, color: { argb: 'FF334155' } };
  styleSection(worksheet.getRow(detailStart), columnCount);
  const detailRows = Math.max(leftDetails.length, rightDetails.length);
  for (let index = 0; index < detailRows; index += 1) {
    const rowNumber = detailStart + index + 1;
    const left = leftDetails[index];
    if (left) {
      const cell = writeMerged(
        worksheet,
        rowNumber,
        1,
        leftEnd,
        `${left[0]}: ${left[1]}`,
      );
      cell.font = { size: 9, color: { argb: 'FF334155' } };
    }
    const right = rightDetails[index];
    if (right) {
      const cell = writeMerged(
        worksheet,
        rowNumber,
        rightStart,
        rightEnd,
        `${right[0]}: ${right[1]}`,
      );
      cell.font = { size: 9, color: { argb: 'FF334155' } };
    }
    worksheet.getRow(rowNumber).height = Math.max(
      19,
      Math.ceil(`${left?.[0] ?? right?.[0]}: ${left?.[1] ?? right?.[1]}`.length / 48) * 14,
    );
  }

  const tableHeaderRow = detailStart + detailRows + 3;
  const header = worksheet.getRow(tableHeaderRow);
  header.values = [undefined, ...headers];
  header.height = 30;
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  applyBorder(header, columnCount);

  data.invoice.items.forEach((line, index) => {
    const rowNumber = tableHeaderRow + index + 1;
    const values: Array<string | number> = [
      line.skuSnapshot,
      line.nameEnSnapshot,
      line.quantity,
    ];
    if (includeMarketPrice) {
      values.push(line.marketPriceSnapshot === null
        ? '—'
        : toNumber(line.marketPriceSnapshot));
    }
    values.push(toNumber(line.unitSellingPrice), toNumber(line.lineTotal));
    const row = worksheet.getRow(rowNumber);
    row.values = [undefined, ...values];
    row.height = Math.max(27, Math.ceil(line.nameEnSnapshot.length / 35) * 14);
    row.eachCell((cell, column) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: index % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF' },
      };
      cell.font = { size: 9, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: column === 2 ? 'left' : column === 1 ? 'left' : 'right',
        wrapText: column === 2,
      };
      if (typeof cell.value === 'number' && column >= 4) {
        cell.numFmt = '"Rs. "#,##0.00;[Red]-"Rs. "#,##0.00';
      }
    });
    applyBorder(row, columnCount);
  });

  let nextRow = tableHeaderRow + data.invoice.items.length + 2;
  const totals: Array<{ label: string; value: number; prominent?: boolean }> = [
    { label: 'Items subtotal', value: toNumber(data.invoice.subtotal) },
  ];
  if (hasDiscount(data)) {
    totals.push({
      label: `Discount (${decimal(data.invoice.discountPercent).toFixed(2)}%)`,
      value: -toNumber(data.invoice.discountAmount),
    });
  }
  if (decimal(data.invoice.packingCharge).gt(0)) {
    totals.push({
      label: 'Packing Price',
      value: toNumber(data.invoice.packingCharge),
    });
  }
  if (includeMarketPrice) {
    const difference = marketPriceDifference(data);
    if (difference) {
      totals.push({
        label: 'Market Price Difference / Estimated Profit',
        value: difference.toNumber(),
      });
    }
  }
  totals.push({
    label: 'Grand Total',
    value: toNumber(data.invoice.grandTotal),
    prominent: true,
  });

  const totalsStart = Math.max(1, columnCount - 2);
  for (const total of totals) {
    worksheet.mergeCells(nextRow, totalsStart, nextRow, columnCount - 1);
    const label = worksheet.getCell(nextRow, totalsStart);
    const value = worksheet.getCell(nextRow, columnCount);
    label.value = total.label;
    value.value = total.value;
    label.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    value.alignment = { horizontal: 'right', vertical: 'middle' };
    label.font = value.font = {
      bold: Boolean(total.prominent),
      size: total.prominent ? 12 : 9,
      color: { argb: total.prominent ? 'FF0F172A' : 'FF475569' },
    };
    value.numFmt = '"Rs. "#,##0.00;[Red]-"Rs. "#,##0.00';
    if (total.prominent) {
      label.border = value.border = {
        top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      };
    }
    worksheet.getRow(nextRow).height = Math.max(
      total.prominent ? 25 : 18,
      Math.ceil(total.label.length / 34) * 14,
    );
    nextRow += 1;
  }
  if (includeMarketPrice && marketPriceDifference(data)) {
    worksheet.mergeCells(nextRow, totalsStart, nextRow, columnCount);
    const note = worksheet.getCell(nextRow, totalsStart);
    note.value = 'Market-price comparison only; this is not accounting profit.';
    note.font = { italic: true, size: 8, color: { argb: 'FF64748B' } };
    note.alignment = { horizontal: 'right' };
    nextRow += 1;
  }
  nextRow += 1;

  if (hasBankDetails(data)) {
    const heading = writeMerged(worksheet, nextRow, 1, columnCount, 'BANK DETAILS');
    heading.font = { bold: true, size: 9, color: { argb: 'FF334155' } };
    styleSection(worksheet.getRow(nextRow), columnCount);
    nextRow += 1;
    const rows: Array<[string, string]> = data.bank.legacyDetails
      ? [
          ['Account details', data.bank.legacyDetails],
          ...(data.bank.branch ? [['Branch', data.bank.branch] as [string, string]] : []),
        ]
      : [
          ['Bank Name', data.bank.bankName],
          ['Account Holder Name', data.bank.accountHolderName],
          ['Account Number', data.bank.accountNumber],
          ['Branch', data.bank.branch],
        ].filter((row): row is [string, string] => Boolean(row[1]));
    for (const [label, value] of rows) {
      const cell = writeMerged(worksheet, nextRow, 1, columnCount, `${label}: ${value}`);
      cell.font = { size: 9, color: { argb: 'FF334155' } };
      worksheet.getRow(nextRow).height = Math.max(18, Math.ceil(`${label}: ${value}`.length / 90) * 14);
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
    .font = { size: 9, color: { argb: 'FF475569' } };
  writeMerged(worksheet, signatureStart + 1, sealStart, columnCount, 'Company Seal', {
    horizontal: 'center',
  }).font = { size: 9, color: { argb: 'FF475569' } };
  signatureLabels.height = 18;

  worksheet.pageSetup.printArea = `A1:${worksheet.getColumn(columnCount).letter}${signatureStart + 1}`;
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
