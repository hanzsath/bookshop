import ExcelJS from 'exceljs';
import {
  applyStudentMatrixQuantityStyle,
  studentMatrixHeaders,
  studentMatrixRowValues,
  type StudentMatrixInput,
  type StudentMatrixItem,
  type StudentMatrixSale,
} from './student-matrix.js';

export function configureStudentMatrixSheet(
  sheet: ExcelJS.Worksheet,
  company: { name: string; code: string },
  input: StudentMatrixInput,
  items: StudentMatrixItem[],
) {
  const headers = studentMatrixHeaders(items);
  const lastColumn = headers.length;
  sheet.columns = headers.map((_header, index) => ({
    key: `column${index + 1}`,
    width: index === 0 ? 18 : index === 1 ? 20 : index < lastColumn - 3 ? 30 : index === lastColumn - 2 ? 18 : 22,
  }));
  sheet.getColumn(1).numFmt = '@';
  sheet.getColumn(2).numFmt = '@';
  items.forEach((_item, index) => { sheet.getColumn(index + 3).numFmt = '0'; });
  sheet.getColumn(lastColumn - 2).numFmt = '"Rs" #,##0.00';
  sheet.getColumn(lastColumn - 1).numFmt = '@';
  sheet.getColumn(lastColumn).numFmt = 'yyyy-mm-dd';
  sheet.mergeCells(1, 1, 1, lastColumn);
  sheet.getCell(1, 1).value = 'Student-Wise Item Quantity Matrix';
  sheet.getCell(1, 1).font = { bold: true, size: 16, color: { argb: 'FF17365D' } };
  sheet.getCell(1, 1).alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 26;
  sheet.mergeCells(2, 1, 2, lastColumn);
  sheet.getCell(2, 1).value = `${company.name} (${company.code})`;
  sheet.getCell(2, 1).font = { bold: true, color: { argb: 'FF334155' } };
  sheet.mergeCells(3, 1, 3, lastColumn);
  sheet.getCell(3, 1).value = `Period: ${input.from} to ${input.to} · Completed sales only; voided sales excluded`;
  sheet.getCell(3, 1).font = { color: { argb: 'FF64748B' }, size: 10 };
  sheet.getRow(1).commit();
  sheet.getRow(2).commit();
  sheet.getRow(3).commit();

  const headerRow = sheet.addRow(headers);
  headerRow.height = 32;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4E89' } };
  headerRow.alignment = { vertical: 'middle', wrapText: true };
  headerRow.eachCell((cell) => {
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: lastColumn },
  };
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return { headers, lastColumn };
}

export function addStudentMatrixSheetRow(
  sheet: ExcelJS.Worksheet,
  sale: StudentMatrixSale,
  items: StudentMatrixItem[],
  rowIndex: number,
) {
  const values = studentMatrixRowValues(sale, items.map(({ id }) => id));
  const row = sheet.addRow(values);
  row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
    cell.border = {
      top: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      left: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
    };
    if (rowIndex % 2 === 0) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    }
    if (columnNumber >= 3 && columnNumber < items.length + 3) {
      const quantity = values[columnNumber - 1] as number;
      applyStudentMatrixQuantityStyle(cell, quantity);
    }
  });
  row.getCell(items.length + 3).font = { bold: true, color: { argb: 'FF17365D' } };
  row.commit();
}
