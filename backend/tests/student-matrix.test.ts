import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {
  applyStudentMatrixQuantityStyle,
  assertStudentMatrixFinancialAccess,
  compareStudentNumberValues,
  createStudentMatrixQuantities,
  studentMatrixDateCell,
  studentMatrixHeaders,
  studentMatrixItemLabel,
  studentMatrixRowValues,
  sortStudentMatrixSales,
  studentMatrixSaleIdsQuery,
  studentMatrixSaleWhere,
  STUDENT_MATRIX_MAX_ITEMS,
  STUDENT_MATRIX_MAX_SALES,
  sortStudentMatrixSales,
} from '../src/modules/exports/student-matrix.js';
import {
  addStudentMatrixSheetRow,
  configureStudentMatrixSheet,
} from '../src/modules/exports/student-matrix-workbook.js';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const itemPencil = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const itemBook = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function matrixSale(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sale-id',
    studentNumber: '001',
    studentBarcode: 'same-barcode',
    saleNumber: 'INV-001',
    saleDate: new Date('2024-06-05T06:00:00.000Z'),
    totalPrice: 2345,
    items: [
      { itemId: itemPencil, quantity: 2 },
      { itemId: itemPencil, quantity: 3 },
      { itemId: itemBook, quantity: 6 },
    ],
    ...overrides,
  };
}

test('matrix columns keep fixed fields first and last with bilingual item labels', () => {
  assert.deepEqual(studentMatrixHeaders([
    { id: itemPencil, nameEn: 'Pencil', nameSi: 'පැන්සල' },
    { id: itemBook, nameEn: 'Book', nameSi: '' },
  ]), [
    'Student Number', 'Student Barcode', 'Pencil (පැන්සල / Pencil)', 'Book',
    'Total Price', 'Sale Number', 'Sale Date',
  ]);
  assert.equal(studentMatrixItemLabel({ id: itemBook, nameEn: 'Book', nameSi: null }), 'Book');
});

test('quantities sum duplicate lines and missing item columns are numeric zero', () => {
  assert.deepEqual(createStudentMatrixQuantities(matrixSale().items, [itemPencil, itemBook, 'missing']), [5, 6, 0]);
});

test('matrix row preserves leading zeros, duplicate barcodes, saved amount and sale identifiers', () => {
  const values = studentMatrixRowValues(matrixSale(), [itemPencil, itemBook]);
  assert.deepEqual(values, [
    '001', 'same-barcode', 5, 6, 2345, 'INV-001', new Date('2024-06-05T00:00:00.000Z'),
  ]);
  assert.equal(typeof values[0], 'string');
  assert.equal(typeof values[4], 'number');
  const sheet = new ExcelJS.Workbook().addWorksheet('Rows');
  const row = sheet.addRow(values);
  assert.equal(row.getCell(1).type, ExcelJS.ValueType.String);
  assert.equal(row.getCell(5).type, ExcelJS.ValueType.Number);
  assert.equal(row.getCell(6).value, 'INV-001');
});

test('student number sort is numeric, keeps leading zeros, and places text and missing values afterward', () => {
  const values = ['20', '010', '2', null, 'A-1', '001', '11', '3', '002', undefined, '10'];
  assert.deepEqual(values.sort(compareStudentNumberValues), [
    '001', '2', '002', '3', '010', '10', '11', '20', 'A-1', null, undefined,
  ]);
});

test('same student sales remain separate and order by date then sale ID', () => {
  const sales = sortStudentMatrixSales([
    matrixSale({ id: 'later', saleNumber: 'INV-003', saleDate: new Date('2024-06-07T00:00:00Z') }),
    matrixSale({ id: 'sale-b', saleNumber: 'INV-002', saleDate: new Date('2024-06-05T00:00:00Z') }),
    matrixSale({ id: 'sale-a', saleNumber: 'INV-001', saleDate: new Date('2024-06-05T00:00:00Z') }),
  ]);
  assert.deepEqual(sales.map(({ id }) => id), ['sale-a', 'sale-b', 'later']);
});

test('duplicate barcode values never group or sort students', () => {
  const sales = sortStudentMatrixSales([
    matrixSale({ id: 'sale-2', studentNumber: '2', studentBarcode: 'reused' }),
    matrixSale({ id: 'sale-1', studentNumber: '1', studentBarcode: 'reused' }),
  ]);
  assert.deepEqual(sales.map(({ studentNumber, studentBarcode }) => [studentNumber, studentBarcode]), [
    ['1', 'reused'], ['2', 'reused'],
  ]);
});

test('global order remains correct when sorted sales are split into export batches', () => {
  const all = sortStudentMatrixSales(['10', '2', '20', '1', '11', '3'].map((studentNumber, index) =>
    matrixSale({ id: `sale-${index}`, studentNumber }),
  ));
  const firstBatch = all.slice(0, 2);
  const secondBatch = all.slice(2, 4);
  const thirdBatch = all.slice(4);
  assert.deepEqual([...firstBatch, ...secondBatch, ...thirdBatch].map(({ studentNumber }) => studentNumber),
    ['1', '2', '3', '10', '11', '20']);
});

test('SQL applies company/date/item filters and global numeric order before pagination', () => {
  const query = studentMatrixSaleIdsQuery({
    companyId,
    from: '2024-06-01',
    to: '2024-06-30',
    selectedItemIds: [itemPencil, itemBook],
  }, 500, 1000);
  assert.match(query.sql, /s\.company_id/);
  assert.match(query.sql, /s\.completed_at >=/);
  assert.match(query.sql, /s\.completed_at <=/);
  assert.match(query.sql, /si\.item_id IN/);
  assert.match(query.sql, /st\.student_number::numeric/);
  assert.match(query.sql, /COLLATE "C"/);
  assert.match(query.sql, /s\.completed_at ASC/);
  assert.match(query.sql, /s\.id ASC/);
  assert.ok(query.sql.indexOf('ORDER BY') < query.sql.indexOf('LIMIT'));
  assert.deepEqual(query.values, [
    companyId,
    new Date('2024-06-01T00:00:00.000Z'),
    new Date('2024-06-30T23:59:59.999Z'),
    itemPencil,
    itemBook,
    500,
    1000,
  ]);
  assert.deepEqual(studentMatrixSaleWhere({
    companyId, from: '2024-06-01', to: '2024-06-30', selectedItemIds: [itemPencil],
  }), {
    companyId,
    status: 'completed',
    completedAt: { gte: new Date('2024-06-01T00:00:00.000Z'), lte: new Date('2024-06-30T23:59:59.999Z') },
    items: { some: { itemId: { in: [itemPencil] } } },
  });
});

test('limits are explicit and finance permission is required for total price', () => {
  assert.equal(STUDENT_MATRIX_MAX_ITEMS, 250);
  assert.equal(STUDENT_MATRIX_MAX_SALES, 200_000);
  assert.throws(() => assertStudentMatrixFinancialAccess(false), /Finance permission is required/);
  assert.doesNotThrow(() => assertStudentMatrixFinancialAccess(true));
});

test('zero quantity cells use muted gray styling while positive cells keep the row style', () => {
  const workbook = new ExcelJS.Workbook();
  const cell = workbook.addWorksheet('Matrix').getCell('C1');
  applyStudentMatrixQuantityStyle(cell, 0);
  assert.equal(cell.value, null);
  assert.equal(cell.fill.fgColor?.argb, 'FFF1F5F9');
  assert.equal(cell.font.color?.argb, 'FF64748B');
  assert.equal(cell.border.left?.color?.argb, 'FFE2E8F0');

  const positive = workbook.getWorksheet('Matrix')!.getCell('C2');
  applyStudentMatrixQuantityStyle(positive, 4);
  assert.equal(positive.fill, undefined);
  assert.equal(positive.font, undefined);
});

test('date-only Excel value uses the saved date in Asia/Colombo', () => {
  const excelDate = studentMatrixDateCell(new Date('2024-06-05T20:00:00.000Z'))!;
  assert.equal(excelDate.toISOString(), '2024-06-06T00:00:00.000Z');
  assert.equal(studentMatrixDateCell(null), null);
  const workbook = new ExcelJS.Workbook();
  const cell = workbook.addWorksheet('Matrix').getCell('G1');
  cell.value = excelDate;
  cell.numFmt = 'yyyy-mm-dd';
  assert.equal(cell.type, ExcelJS.ValueType.Date);
  assert.equal(cell.numFmt, 'yyyy-mm-dd');
});

test('streamed workbook has the expected headers, values, types, filters and zero styling', async () => {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true });
  const sheet = workbook.addWorksheet('Student Item Matrix', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const items = [
    { id: itemPencil, nameEn: 'Pencil', nameSi: 'පැන්සල' },
    { id: itemBook, nameEn: 'Book', nameSi: null },
    { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', nameEn: 'Rule', nameSi: null },
  ];
  configureStudentMatrixSheet(sheet as unknown as ExcelJS.Worksheet, { name: 'Company A', code: 'CA' }, {
    companyId, from: '2024-06-01', to: '2024-06-30', selectedItemIds: items.map(({ id }) => id),
  }, items);
  const orderedSales = sortStudentMatrixSales([
    matrixSale({
      id: 'sale-010', studentNumber: '010', studentBarcode: '23460', saleNumber: 'INV-010',
      saleDate: new Date('2024-06-08T06:00:00Z'), totalPrice: 750,
      items: [{ itemId: itemBook, quantity: 2 }, { itemId: items[2].id, quantity: 3 }],
    }),
    matrixSale(),
    matrixSale({
      id: 'sale-002', studentNumber: '002', studentBarcode: '23457', saleNumber: 'INV-002',
      saleDate: new Date('2024-06-06T06:00:00Z'), totalPrice: 850,
      items: [{ itemId: itemBook, quantity: 3 }, { itemId: items[2].id, quantity: 2 }],
    }),
  ]);
  orderedSales.forEach((sale, index) =>
    addStudentMatrixSheetRow(sheet as unknown as ExcelJS.Worksheet, sale, items, index),
  );
  sheet.commit();
  await workbook.commit();

  const readback = new ExcelJS.Workbook();
  await readback.xlsx.load(Buffer.concat(chunks));
  const matrix = readback.getWorksheet('Student Item Matrix')!;
  assert.equal(matrix.getCell('A1').value, 'Student-Wise Item Quantity Matrix');
  assert.deepEqual(matrix.getRow(4).values.slice(1), [
    'Student Number', 'Student Barcode', 'Pencil (පැන්සල / Pencil)', 'Book', 'Rule',
    'Total Price', 'Sale Number', 'Sale Date',
  ]);
  assert.equal(matrix.getCell('A5').value, '001');
  assert.equal(matrix.getCell('A5').type, ExcelJS.ValueType.String);
  assert.equal(matrix.getCell('B5').value, 'same-barcode');
  assert.equal(matrix.getCell('C5').value, 5);
  assert.equal(matrix.getCell('D5').value, 6);
  assert.equal(matrix.getCell('E5').value, 0);
  assert.equal(matrix.getCell('E5').fill.fgColor?.argb, 'FFF1F5F9');
  assert.equal(matrix.getCell('E5').font.color?.argb, 'FF64748B');
  assert.equal(matrix.getCell('F5').value, 2345);
  assert.equal(matrix.getCell('F5').type, ExcelJS.ValueType.Number);
  assert.equal(matrix.getCell('F5').numFmt, '"Rs" #,##0.00');
  assert.equal(matrix.getCell('G5').value, 'INV-001');
  assert.equal(matrix.getCell('H5').type, ExcelJS.ValueType.Date);
  assert.equal(matrix.getCell('H5').numFmt, 'yyyy-mm-dd');
  assert.deepEqual([matrix.getCell('A6').value, matrix.getCell('B6').value,
    matrix.getCell('C6').value, matrix.getCell('D6').value, matrix.getCell('E6').value,
    matrix.getCell('F6').value, matrix.getCell('G6').value],
  ['002', '23457', 0, 3, 2, 850, 'INV-002']);
  assert.deepEqual([matrix.getCell('A7').value, matrix.getCell('B7').value,
    matrix.getCell('F7').value, matrix.getCell('G7').value],
  ['010', '23460', 750, 'INV-010']);
  assert.equal(matrix.views[0].ySplit, 4);
  assert.ok(matrix.autoFilter);
});
