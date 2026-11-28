import ExcelJS from 'exceljs';
import type { Writable } from 'node:stream';
import { handOverItemLabel, handOverTotalRow, type HandOverInput, type HandOverReport } from './hand-over-items.js';

const BORDER_COLOR = 'FFD7E2DC';
const DATA_BORDER = {
  top: { style: 'thin' as const, color: { argb: BORDER_COLOR } },
  left: { style: 'thin' as const, color: { argb: BORDER_COLOR } },
  bottom: { style: 'thin' as const, color: { argb: BORDER_COLOR } },
  right: { style: 'thin' as const, color: { argb: BORDER_COLOR } },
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
    sheet.getColumn(index).numFmt = '#,##0;[Red](#,##0);"—"';
    sheet.getColumn(index).alignment = { horizontal: 'center', vertical: 'middle' };
  }

  for (const [rowNumber, value, size] of [
    [1, businessName || 'KUMARI ENTERPRISE', 17],
    [2, 'HAND OVER ITEMS', 14],
    [3, `Company: ${companyName}`, 11],
  ] as const) {
    sheet.mergeCells(rowNumber, 1, rowNumber, lastColumn);
    const cell = sheet.getCell(rowNumber, 1);
    cell.value = value;
    cell.font = { bold: rowNumber < 3, size, color: { argb: rowNumber === 1 ? 'FF285749' : 'FF263B32' } };
    cell.alignment = { vertical: 'middle' };
    sheet.getRow(rowNumber).height = rowNumber === 1 ? 27 : 23;
  }

  const headerRowNumber = 5;
  const headerRow = sheet.getRow(headerRowNumber);
  headerRow.values = headers;
  headerRow.height = 38;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF285749' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.eachCell({ includeEmpty: true }, (cell) => { cell.border = DATA_BORDER; });

  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return { headers, headerRowNumber, lastColumn };
}

export function addHandOverDataRow(sheet: ExcelJS.Worksheet, row: HandOverReport['rows'][number], items: HandOverReport['items'], rowIndex: number) {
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
    cell.border = DATA_BORDER;
    cell.fill = {
      type: 'pattern', pattern: 'solid',
      fgColor: { argb: rowIndex % 2 === 0 ? 'FFFFFFFF' : 'FFE8F1F7' },
    };
    if (columnNumber <= 2) cell.alignment = { horizontal: 'left', vertical: 'middle' };
    if (columnNumber === 3) cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  excelRow.height = 21;
  excelRow.commit();
}

export function addHandOverTotalRow(sheet: ExcelJS.Worksheet, report: HandOverReport) {
  const total = sheet.addRow(handOverTotalRow(report));
  total.height = 23;
  total.font = { bold: true, color: { argb: 'FF203B31' } };
  total.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCE3D5' } };
  total.alignment = { vertical: 'middle' };
  total.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
    cell.border = DATA_BORDER;
    if (columnNumber === 1 || columnNumber === 2) cell.alignment = { horizontal: 'left', vertical: 'middle' };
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
  report.rows.forEach((row, index) => {
    addHandOverDataRow(sheet as unknown as ExcelJS.Worksheet, row, report.items, index);
  });
  addHandOverTotalRow(sheet as unknown as ExcelJS.Worksheet, report);
  sheet.commit();
  await workbook.commit();
}

