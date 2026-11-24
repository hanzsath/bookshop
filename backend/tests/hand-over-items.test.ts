import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {
  assertHandOverFinancialAccess,
  assertHandOverSize,
  buildHandOverReport,
  handOverFilename,
  handOverItemLabel,
  handOverQuantityQuery,
  handOverSalesCountQuery,
  handOverStudentQuery,
  handOverTotalRow,
  HandOverInputSchema,
} from '../src/modules/exports/hand-over-items.js';
import {
  addHandOverDataRow,
  addHandOverTotalRow,
  configureHandOverWorksheet,
} from '../src/modules/exports/hand-over-items-workbook.js';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const penId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const bookId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const input = HandOverInputSchema.parse({ companyId, selectedItemIds: [penId, bookId], language: 'en' });

function fixture() {
  return buildHandOverReport({
    items: [
      { id: penId, sku: 'P-1', nameEn: 'Pencil', nameSi: 'පැන්සල' },
      { id: bookId, sku: 'B-1', nameEn: '80 Page Book', nameSi: null },
    ],
    students: [
      { id: 'student10', studentNumber: '010', barcode: '00010', amountWithPacking: 1850 },
      { id: 'student2', studentNumber: '002', barcode: null, amountWithPacking: 2450 },
      { id: 'student1', studentNumber: '1', barcode: '00001', amountWithPacking: 850 },
    ],
    quantities: [
      { studentId: 'student10', itemId: bookId, quantity: 2 },
      { studentId: 'student10', itemId: bookId, quantity: 1 },
      { studentId: 'student2', itemId: penId, quantity: 5 },
      { studentId: 'student1', itemId: bookId, quantity: 4 },
    ],
  });
}

test('input accepts only company, selected items, and language with bounded unique IDs', () => {
  assert.equal(input.language, 'en');
  assert.equal(HandOverInputSchema.safeParse({ ...input, total: 99 }).success, false);
  assert.equal(HandOverInputSchema.safeParse({ ...input, selectedItemIds: [penId, penId] }).success, false);
  assert.equal(HandOverInputSchema.safeParse({ ...input, selectedItemIds: [] }).success, false);
});

test('English and Sinhala headers use selected names with English fallback', () => {
  const report = fixture();
  assert.equal(handOverItemLabel(report.items[0], 'en'), 'Pencil');
  assert.equal(handOverItemLabel(report.items[0], 'si'), 'පැන්සල');
  assert.equal(handOverItemLabel(report.items[1], 'si'), '80 Page Book');
});

test('groups unique students, combines bill quantities, sums saved amounts and sorts naturally', () => {
  const report = fixture();
  assert.deepEqual(report.rows.map((row) => [row.studentNumber, row.barcode]), [
    ['1', '00001'], ['002', null], ['010', '00010'],
  ]);
  assert.equal(report.rows[2].quantities[bookId], 3);
  assert.equal(report.rows[2].quantities[penId], 0);
  assert.equal(report.rows[0].amountWithPacking, 850);
  assert.deepEqual(report.totals, { studentCount: 3, quantities: { [penId]: 5, [bookId]: 7 } });
  assert.deepEqual(handOverTotalRow(report), ['TOTAL', '3 Students', null, 5, 7]);
  assert.equal(report.rows.some((row) => row.amountWithPacking === 5150), false);
});

test('students with no selected item lines remain in the report with zero quantities and empty reports total zero', () => {
  const report = buildHandOverReport({
    students: [{ id: 's', studentNumber: '3', barcode: null, amountWithPacking: 125 }],
    items: [{ id: penId, sku: 'P-1', nameEn: 'Pencil', nameSi: null }],
    quantities: [],
  });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].quantities[penId], 0);
  assert.deepEqual(handOverTotalRow(report), ['TOTAL', '1 Students', null, 0]);

  const empty = buildHandOverReport({ students: [], items: [{ id: penId, sku: 'P-1', nameEn: 'Pencil', nameSi: null }], quantities: [] });
  assert.deepEqual(handOverTotalRow(empty), ['TOTAL', '0 Students', null, 0]);
});

test('queries restrict to completed sales, use saved grand totals, group by stable IDs and parameterize filters', () => {
  const studentQuery = handOverStudentQuery(companyId);
  const saleCountQuery = handOverSalesCountQuery(companyId);
  const quantityQuery = handOverQuantityQuery(companyId, [penId, bookId]);
  assert.match(saleCountQuery.sql, /s\.status = 'completed'/);
  assert.match(saleCountQuery.sql, /LIMIT/);
  assert.ok(saleCountQuery.values.includes(companyId));
  assert.match(studentQuery.sql, /s\.status = 'completed'/);
  assert.match(studentQuery.sql, /SUM\(s\.grand_total\)/);
  assert.match(studentQuery.sql, /st\.company_id/);
  assert.match(studentQuery.sql, /GROUP BY st\.id/);
  assert.match(studentQuery.sql, /st\.student_number::numeric/);
  assert.match(studentQuery.sql, /LIMIT/);
  assert.match(quantityQuery.sql, /s\.status = 'completed'/);
  assert.match(quantityQuery.sql, /SUM\(si\.quantity\)/);
  assert.match(quantityQuery.sql, /GROUP BY s\.student_id, si\.item_id/);
  assert.match(quantityQuery.sql, /st\.company_id/);
  assert.ok(quantityQuery.values.includes(companyId));
  assert.ok(quantityQuery.values.includes(penId));
  assert.ok(quantityQuery.values.includes(bookId));
});

test('finance permission is mandatory and report-size limits fail instead of truncating', () => {
  assert.throws(() => assertHandOverFinancialAccess(false), { status: 403 });
  assert.doesNotThrow(() => assertHandOverFinancialAccess(true));
  assert.doesNotThrow(() => assertHandOverSize(100, 20));
  assert.throws(() => assertHandOverSize(20_001, 1), { status: 413 });
  assert.throws(() => assertHandOverSize(5_000, 250), { status: 413 });
});

test('filename keeps safe Unicode company text and uses the Asia/Colombo report date', () => {
  assert.equal(handOverFilename('සිංහල / Enterprise', new Date('2026-11-24T19:00:00.000Z')),
    'Hand_Over_Items_සිංහල_Enterprise_2026-11-25.xlsx');
});

test('Excel workbook readback verifies layout, text IDs, amounts, blank money total and quantity totals', async () => {
  const report = fixture();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Hand Over Items');
  const { headerRowNumber, lastColumn } = configureHandOverWorksheet(sheet, input, report, 'KUMARI ENTERPRISE', 'Alpha Company');
  sheet.autoFilter = { from: { row: headerRowNumber, column: 1 }, to: { row: headerRowNumber + report.rows.length, column: lastColumn } };
  report.rows.forEach((row, index) => addHandOverDataRow(sheet, row, report.items, index));
  addHandOverTotalRow(sheet, report);
  const bytes = await workbook.xlsx.writeBuffer();
  const readBack = new ExcelJS.Workbook();
  await readBack.xlsx.load(bytes);
  const result = readBack.getWorksheet('Hand Over Items')!;
  assert.equal(readBack.worksheets.length, 1);
  assert.equal(result.getCell('A1').value, 'KUMARI ENTERPRISE');
  assert.equal(result.getCell('A2').value, 'HAND OVER ITEMS');
  assert.equal(result.getCell('A3').value, 'Company: Alpha Company');
  assert.deepEqual(result.getRow(5).values.slice(1), ['Student Number', 'Barcode', 'Amount with Packing', 'Pencil', '80 Page Book']);
  assert.equal(result.getCell('A6').value, '1');
  assert.equal(result.getCell('A6').type, ExcelJS.ValueType.String);
  assert.equal(result.getCell('B7').value, '—');
  assert.equal(result.getCell('C6').value, 850);
  assert.equal(result.getCell('D6').value, 0);
  assert.equal(result.getCell('D6').numFmt, '#,##0;[Red](#,##0);"—"');
  assert.equal(result.getCell('A9').value, 'TOTAL');
  assert.equal(result.getCell('B9').value, '3 Students');
  assert.equal(result.getCell('C9').value, null);
  assert.equal(result.getCell('D9').value, 5);
  assert.equal(result.getCell('E9').value, 7);
  assert.equal(result.getCell('A9').fill.fgColor?.argb, 'FFCCE3D5');
  assert.equal(result.getCell('A5').fill.fgColor?.argb, 'FF285749');
  assert.equal(result.getCell('A6').fill.fgColor?.argb, 'FFFFFFFF');
  assert.equal(result.getCell('A7').fill.fgColor?.argb, 'FFE8F1F7');
  assert.equal(result.views[0].ySplit, 5);
  assert.equal(result.views[0].xSplit, 3);
  assert.ok(result.autoFilter);
});

test('Sinhala workbook header is Unicode and falls back to English for missing names', async () => {
  const report = fixture();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Hand Over Items');
  const sinhalaInput = HandOverInputSchema.parse({ ...input, language: 'si' });
  configureHandOverWorksheet(sheet, sinhalaInput, report, 'KUMARI ENTERPRISE', 'Alpha Company');
  const bytes = await workbook.xlsx.writeBuffer();
  const readBack = new ExcelJS.Workbook();
  await readBack.xlsx.load(bytes);
  assert.equal(readBack.getWorksheet('Hand Over Items')!.getCell('D5').value, 'පැන්සල');
  assert.equal(readBack.getWorksheet('Hand Over Items')!.getCell('E5').value, '80 Page Book');
});

