import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ITEM_PDF_EXPORT_COLUMNS,
  buildItemPdfExportRequest,
  mayExportItemPdf,
  toggleItemPdfColumn,
} from '../src/lib/item-pdf-export.ts';

test('Items PDF export visibility is restricted to the authenticated superadmin role', () => {
  assert.equal(mayExportItemPdf('superadmin'), true);
  for (const role of ['admin', 'user', 'viewer', 'custom', null, undefined]) {
    assert.equal(mayExportItemPdf(role), false, String(role));
  }
});

test('all eight item PDF columns are selected by default in the required order', () => {
  assert.deepEqual(ITEM_PDF_EXPORT_COLUMNS.map(({ id }) => id), [
    'sku', 'item', 'cost', 'market', 'selling', 'availableStock', 'studentBilling', 'status',
  ]);
});

test('item PDF column controls support clear, select all, and toggling', () => {
  const none = [];
  const all = ITEM_PDF_EXPORT_COLUMNS.map(({ id }) => id);
  assert.deepEqual(toggleItemPdfColumn(all, 'sku'), all.filter((column) => column !== 'sku'));
  assert.deepEqual(toggleItemPdfColumn(none, 'sku'), ['sku']);
});

test('item PDF request preserves selected options and trims the search term', () => {
  assert.deepEqual(buildItemPdfExportRequest({
    columns: ['sku', 'availableStock'],
    scope: 'matching',
    q: '  blue pen  ',
    status: 'inactive',
    billing: 'disabled',
    stock: 'out',
    orientation: 'portrait',
    includeCompanyHeader: false,
    includeGeneratedAt: true,
  }), {
    columns: ['sku', 'availableStock'],
    scope: 'matching',
    q: 'blue pen',
    status: 'inactive',
    billing: 'disabled',
    stock: 'out',
    orientation: 'portrait',
    includeCompanyHeader: false,
    includeGeneratedAt: true,
  });
});
