import assert from 'node:assert/strict';
import test from 'node:test';
import { ItemUpdateSchema } from '../src/modules/items/routes.js';

test('item SKU updates trim whitespace and preserve leading zeros as text', () => {
  assert.deepEqual(ItemUpdateSchema.parse({ sku: ' 09 ' }), { sku: '09' });
  assert.deepEqual(ItemUpdateSchema.parse({ sku: '001' }), { sku: '001' });
});

test('item SKU updates reject empty or oversized values and remain optional', () => {
  assert.equal(ItemUpdateSchema.safeParse({ sku: '' }).success, false);
  assert.equal(ItemUpdateSchema.safeParse({ sku: '   ' }).success, false);
  assert.equal(ItemUpdateSchema.safeParse({ sku: 'x'.repeat(61) }).success, false);
  assert.deepEqual(ItemUpdateSchema.parse({ nameEn: 'Updated name' }), { nameEn: 'Updated name' });
});

test('sales invoice SKU snapshots are backfilled and PDFs use the saved snapshot', async () => {
  const { readFile } = await import('node:fs/promises');
  const migration = await readFile(
    new URL('../prisma/migrations/20261120130000_sale_item_sku_snapshots/migration.sql', import.meta.url),
    'utf8',
  );
  const billPdf = await readFile(new URL('../src/modules/sales/bill-pdf.ts', import.meta.url), 'utf8');

  assert.match(migration, /UPDATE sale_items[\s\S]*SET sku_snapshot = item\.sku/);
  assert.match(billPdf, /skuSnapshot: true/);
  assert.match(billPdf, /sku: line\.skuSnapshot/);
});
