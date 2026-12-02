import ExcelJS from 'exceljs';
import type { Writable } from 'node:stream';
import { handOverItemLabel, handOverTotalRow, type HandOverInput, type HandOverReport } from './hand-over-items.js';
import { APPLICATION_IDENTITY } from '../settings/business-profile.js';

const BLACK = 'FF000000';
const WHITE = 'FFFFFFFF';
const FONT_NAME = 'Calibri';
const DATA_BORDER = {
  top: { style: 'thin' as const, color: { argb: BLACK } },
  left: { style: 'thin' as const, color: { argb: BLACK } },
  bottom: { style: 'thin' as const, color: { argb: BLACK } },
  right: { style: 'thin' as const, color: { argb: BLACK } },
};
const HEADER_BORDER = {
  top: { style: 'medium' as const, color: { argb: BLACK } },
  left: { style: 'medium' as const, color: { argb: BLACK } },
  bottom: { style: 'medium' as const, color: { argb: BLACK } },
  right: { style: 'medium' as const, color: { argb: BLACK } },
};
const TOTAL_BORDER = {
  top: { style: 'medium' as const, color: { argb: BLACK } },
  left: { style: 'thin' as const, color: { argb: BLACK } },
  bottom: { style: 'thin' as const, color: { argb: BLACK } },
  right: { style: 'thin' as const, color: { argb: BLACK } },
};
const WHITE_FILL = {
  type: 'pattern' as const,
  pattern: 'solid' as const,
  fgColor: { argb: WHITE },
};

export function configureHandOverWorksheet(
  sheet: ExcelJS.Worksheet,
  input: HandOverInput,
  report: HandOverReport,
  businessName: string,
  companyName: string,
) {
  const headers = [
    'Student Number',
    'Barcode',
    'Amount with Packing',
    ...report.items.map((item) => handOverItemLabel(item, input.language)),
  ];
  const lastColumn = headers.length;
  sheet.columns = headers.map((header, index) => ({
    key: `column${index + 1}`,
    width: index === 0 ? 19 : index === 1 ? 20 : index === 2 ? 24 : Math.min(30, Math.max(16, header.length + 2)),
  }));
  sheet.getColumn(1).numFmt = '@';
  sheet.getColumn(2).numFmt = '@';
  sheet.getColumn(3).numFmt = '#,##0.00';
  for (let index = 4; index <= lastColumn; index += 1) {
    sheet.getColumn(index).numFmt = '#,##0;(#,##0);0';
    sheet.getColumn(index).alignment = { horizontal: 'center', vertical: 'middle' };
  }

  for (const [rowNumber, value, size] of [
    [1, businessName || APPLICATION_IDENTITY, 18],
    [2, 'HAND OVER ITEMS', 15],
    [3, `Company: ${companyName}`, 11],
  ] as const) {
    sheet.mergeCells(rowNumber, 1, rowNumber, lastColumn);
    const cell = sheet.getCell(rowNumber, 1);
    cell.value = value;
    cell.font = { name: FONT_NAME, bold: rowNumber < 3, size, color: { argb: BLACK } };
    cell.fill = WHITE_FILL;
    cell.alignment = { vertical: 'middle' };
    sheet.getRow(rowNumber).height = rowNumber === 1 ? 27 : 23;
  }

  const headerRowNumber = 5;
  const headerRow = sheet.getRow(headerRowNumber);
  headerRow.values = headers;
  const wrappedHeaderLines = headers.reduce((maximum, header, index) => {
    const width = sheet.getColumn(index + 1).width ?? 16;
    return Math.max(maximum, Math.ceil(header.length / width));
  }, 1);
  headerRow.height = Math.max(42, wrappedHeaderLines * 18 + 10);
  headerRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: FONT_NAME, bold: true, color: { argb: BLACK }, size: 12 };
    cell.fill = WHITE_FILL;
    cell.border = HEADER_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return { headers, headerRowNumber, lastColumn };
}

export function addHandOverDataRow(sheet: ExcelJS.Worksheet, row: HandOverReport['rows'][number], items: HandOverReport['items']) {
  const excelRow = sheet.addRow([
    row.studentNumber,
    row.barcode ?? '—',
    row.amountWithPacking,
    ...items.map(({ id }) => {
      const quantity = row.quantities[id];
      return quantity == null || quantity === 0 ? null : quantity;
    }),
  ]);
  excelRow.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
    cell.font = { name: FONT_NAME, size: 11, color: { argb: BLACK } };
    cell.border = DATA_BORDER;
    cell.fill = WHITE_FILL;
    if (columnNumber <= 2) cell.alignment = { horizontal: 'center', vertical: 'middle' };
    if (columnNumber === 3) cell.alignment = { horizontal: 'right', vertical: 'middle' };
    if (columnNumber >= 4) cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  excelRow.height = 21;
  excelRow.commit();
}

export function addHandOverTotalRow(sheet: ExcelJS.Worksheet, report: HandOverReport) {
  const total = sheet.addRow(handOverTotalRow(report));
  total.height = 23;
  total.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
    cell.font = { name: FONT_NAME, bold: true, size: 12, color: { argb: BLACK } };
    cell.fill = WHITE_FILL;
    cell.border = TOTAL_BORDER;
    if (columnNumber === 1 || columnNumber === 2) cell.alignment = { horizontal: 'left', vertical: 'middle' };
    if (columnNumber === 3) cell.alignment = { horizontal: 'right', vertical: 'middle' };
    if (columnNumber >= 4) cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  // Amount with Packing is intentionally empty in the final row.
  total.getCell(3).value = null;
  total.getCell(3).numFmt = '#,##0.00';
  total.commit();
}

/** Shared streaming writer used by the download route and workbook regression tests. */
export async function writeHandOverWorkbook(
  output: Writable,
  input: HandOverInput,
  report: HandOverReport,
  businessName: string,
  companyName: string,
  generatedAt = new Date(),
): Promise<void> {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: output,
    useStyles: true,
    useSharedStrings: false,
  });
  workbook.creator = 'Bookshop Management';
  workbook.created = generatedAt;
  const sheet = workbook.addWorksheet('Hand Over Items', {
    views: [{ state: 'frozen', ySplit: 5, xSplit: 3 }],
  });
  const configured = configureHandOverWorksheet(
    sheet as unknown as ExcelJS.Worksheet,
    input,
    report,
    businessName,
    companyName,
  );
  sheet.autoFilter = {
    from: { row: configured.headerRowNumber, column: 1 },
    to: {
      row: configured.headerRowNumber + Math.max(0, report.rows.length),
      column: configured.lastColumn,
    },
  };
  report.rows.forEach((row) => {
    addHandOverDataRow(sheet as unknown as ExcelJS.Worksheet, row, report.items);
  });
  addHandOverTotalRow(sheet as unknown as ExcelJS.Worksheet, report);
  sheet.commit();
  await workbook.commit();
}

