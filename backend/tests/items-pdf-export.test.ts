import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ITEM_PDF_COLUMNS,
  ItemPdfExportSchema,
  buildItemPdfWhere,
} from '../src/modules/items/export-rules.js';
import {
  colomboDateFilePart,
  itemPdfDownloadMetadata,
  makeItemPdfColumns,
  renderItemsPdf,
} from '../src/modules/items/pdf.js';

const defaultOptions = ItemPdfExportSchema.parse({
  columns: [...ITEM_PDF_COLUMNS],
  scope: 'matching',
  q: 'pen',
  status: 'active',
  billing: 'enabled',
  stock: 'low',
  orientation: 'landscape',
  includeCompanyHeader: true,
  includeGeneratedAt: true,
});

function item(index: number) {
  return {
    sku: `00${index}`,
    nameEn: `Long item name ${index} ${'classroom stationery '.repeat(4)}`,
    nameSi: `භාණ්ඩය ${index}`,
    costPrice: '20.00',
    marketPrice: null,
    sellingPrice: '30.00',
    quantity: index,
    studentBillingEnabled: index % 2 === 0,
    isActive: index % 3 !== 0,
  };
}

function pdfPageCount(pdf: Buffer): number {
  return [...pdf.toString('latin1').matchAll(/\/Type \/Page\b/g)].length;
}

test('item PDF request strictly validates selected columns and options without company IDs', () => {
  assert.equal(defaultOptions.columns.length, 8);
  assert.equal(ItemPdfExportSchema.safeParse({ ...defaultOptions, columns: [] }).success, false);
  assert.equal(ItemPdfExportSchema.safeParse({ ...defaultOptions, columns: ['privateField'] }).success, false);
  assert.equal(ItemPdfExportSchema.safeParse({ ...defaultOptions, columns: ['sku', 'sku'] }).success, false);
  assert.equal(ItemPdfExportSchema.safeParse({ ...defaultOptions, companyId: 'forged-company' }).success, false);
  assert.equal(ItemPdfExportSchema.safeParse({ ...defaultOptions, orientation: 'square' }).success, false);
});

test('matching item export follows search, status, billing, and stock candidate filters', () => {
  const where = buildItemPdfWhere(defaultOptions) as { AND: unknown[] };
  assert.equal(where.AND.length, 4);
  assert.equal(buildItemPdfWhere({ ...defaultOptions, scope: 'all' }) instanceof Object, true);
  assert.deepEqual(buildItemPdfWhere({ ...defaultOptions, scope: 'all' }), {});
  const stockClause = where.AND[3] as { inventory: { is: { quantity: { gt: number } } } };
  assert.deepEqual(stockClause.inventory.is.quantity, { gt: 0 });
});

test('selected PDF columns follow the fixed order and fit the requested page width', () => {
  const selected = ['status', 'sku', 'availableStock', 'item'] as const;
  const columns = makeItemPdfColumns(selected, 530);
  assert.deepEqual(columns.map(({ key }) => key), ['sku', 'item', 'availableStock', 'status']);
  assert.ok(Math.abs(columns.reduce((sum, column) => sum + column.width, 0) - 530) < 0.001);
});

test('PDF renderer creates a valid empty report and handles long multi-page lists', async () => {
  const empty = await renderItemsPdf({
    rows: [],
    business: { name: 'Shared Business', address: 'Main Road', phone: '0112345678' },
    logo: null,
    options: defaultOptions,
    generatedAt: new Date('2026-11-20T06:00:00.000Z'),
  });
  assert.ok(empty.subarray(0, 5).toString() === '%PDF-');
  assert.equal(pdfPageCount(empty), 1, 'empty report must not gain a footer-only page');

  const manyRows = await renderItemsPdf({
    rows: Array.from({ length: 75 }, (_, index) => item(index + 1)),
    business: { name: 'Shared Business', tagline: 'Books and supplies', address: 'Main Road' },
    logo: null,
    options: defaultOptions,
    generatedAt: new Date('2026-11-20T06:00:00.000Z'),
  });
  assert.ok(manyRows.subarray(0, 5).toString() === '%PDF-');
  assert.ok(pdfPageCount(manyRows) > 1);
  assert.equal(colomboDateFilePart(new Date('2026-11-19T20:00:00.000Z')), '2026-11-20');
});

test('PDF download metadata uses a Colombo-dated safe filename and private PDF headers', () => {
  const metadata = itemPdfDownloadMetadata(new Date('2026-11-19T20:00:00.000Z'));
  assert.equal(metadata.filename, 'items-inventory-2026-11-20.pdf');
  assert.equal(metadata.headers['Content-Type'], 'application/pdf');
  assert.equal(metadata.headers['Content-Disposition'], 'attachment; filename="items-inventory-2026-11-20.pdf"');
  assert.equal(metadata.headers['Cache-Control'], 'private, no-store, max-age=0');
});

test('rendered reports honor selected columns and omit unselected-column layout space', async () => {
  const selectedOptions = ItemPdfExportSchema.parse({
    ...defaultOptions,
    columns: ['sku', 'item'],
    orientation: 'portrait',
    includeCompanyHeader: false,
    includeGeneratedAt: false,
  });
  const selected = makeItemPdfColumns(selectedOptions.columns, 531);
  assert.deepEqual(selected.map(({ label }) => label), ['SKU', 'Item']);
  const pdf = await renderItemsPdf({
    rows: [item(1)],
    business: { name: 'Shared Business' },
    logo: null,
    options: selectedOptions,
    generatedAt: new Date(),
  });
  assert.ok(pdf.byteLength > 1000);
});
