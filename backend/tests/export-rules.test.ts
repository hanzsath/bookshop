import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createExportRow,
  DownloadSchema,
  EXPORT_COLUMNS,
  selectExportColumns,
} from '../src/modules/exports/export-rules.js';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const itemId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const validInput = {
  companyId,
  from: '2026-01-01',
  to: '2026-01-31',
  selectedItemIds: [itemId],
  columns: ['saleNumber', 'studentNumber', 'studentBarcode', 'sku', 'quantity'],
};

test('validates date ranges and selected item identifiers', () => {
  assert.equal(DownloadSchema.safeParse(validInput).success, true);
  assert.equal(
    DownloadSchema.safeParse({ ...validInput, to: '2026-01-00' }).success,
    false,
  );
  assert.equal(
    DownloadSchema.safeParse({ ...validInput, from: '2026-02-01' }).success,
    false,
  );
  assert.equal(
    DownloadSchema.safeParse({ ...validInput, selectedItemIds: [] }).success,
    false,
  );
  assert.equal(
    DownloadSchema.safeParse({
      ...validInput,
      selectedItemIds: [itemId, itemId],
    }).success,
    false,
  );
});

test('export columns allow student identifiers but not student personal details', () => {
  assert.ok(EXPORT_COLUMNS.includes('studentNumber'));
  assert.ok(EXPORT_COLUMNS.includes('studentBarcode'));
  assert.equal((EXPORT_COLUMNS as readonly string[]).includes('studentName'), false);
  assert.equal(DownloadSchema.safeParse({
    ...validInput,
    columns: ['studentName'],
  }).success, false);
});

test('financial columns require an effective finance permission', () => {
  assert.deepEqual(selectExportColumns(['quantity', 'quantity'], false), ['quantity']);
  assert.throws(
    () => selectExportColumns(['unitPrice'], false),
    /Financial permission is required/,
  );
  assert.deepEqual(selectExportColumns(['unitPrice'], true), ['unitPrice']);
});

test('export rows contain only selected identifiers and columns', () => {
  const row = createExportRow({
    saleNumber: 'INV-001',
    completedAt: new Date('2026-01-02T10:00:00.000Z'),
    studentNumber: 'ST-01',
    studentBarcode: 'BC-01',
    sku: 'PEN-01',
    itemNameEn: 'Pen',
    itemNameSi: 'පෑන',
    quantity: 2,
    unitPrice: 25,
    lineTotal: 50,
    packingCharge: 10,
    subtotal: 50,
    grandTotal: 60,
  }, ['studentNumber', 'studentBarcode', 'sku', 'quantity'], true);

  assert.deepEqual(row, {
    studentNumber: 'ST-01',
    studentBarcode: 'BC-01',
    sku: 'PEN-01',
    quantity: 2,
  });
  assert.equal('studentName' in row, false);
  assert.equal('unitPrice' in row, false);
});

test('bill-level totals are written once per sale, not once per item line', () => {
  const row = createExportRow({
    saleNumber: 'INV-001',
    completedAt: null,
    studentNumber: 'ST-01',
    studentBarcode: null,
    sku: 'PEN-02',
    itemNameEn: 'Pencil',
    itemNameSi: 'පැන්සල',
    quantity: 1,
    unitPrice: 10,
    lineTotal: 10,
    packingCharge: 5,
    subtotal: 10,
    grandTotal: 15,
  }, ['saleNumber', 'packingCharge', 'grandTotal', 'quantity'], false);

  assert.deepEqual(row, {
    saleNumber: null,
    packingCharge: null,
    grandTotal: null,
    quantity: 1,
  });
});
