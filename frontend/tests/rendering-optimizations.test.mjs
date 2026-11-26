import assert from 'node:assert/strict';
import test from 'node:test';
import { indexSaleItems } from '../src/lib/sale-item-index.ts';
import { summarizeItemCatalogue } from '../src/lib/item-catalogue-summary.ts';

test('sale item index resolves selected items and preserves first-match behavior', () => {
  const first = { id: 'one', sku: '01' };
  const second = { id: 'two', sku: '10' };
  const duplicate = { id: 'one', sku: '99' };
  const index = indexSaleItems([first, second, duplicate]);

  assert.equal(index.get('one'), first);
  assert.equal(index.get('two'), second);
  assert.equal(index.get('missing'), undefined);
  assert.equal(indexSaleItems([]).size, 0);
});

test('catalogue summary matches the existing active and low-stock counting rules', () => {
  const items = [
    { id: '1', isActive: true, inventory: { quantity: 1, lowStockThreshold: 2 } },
    { id: '2', isActive: true, inventory: { quantity: 0, lowStockThreshold: 2 } },
    { id: '3', isActive: false, inventory: { quantity: 3, lowStockThreshold: 2 } },
    { id: '4', isActive: false },
    { id: '5', isActive: true, inventory: { quantity: Number.NaN, lowStockThreshold: 2 } },
  ];

  assert.deepEqual(summarizeItemCatalogue(items), {
    total: 5, active: 3, inactive: 2, lowStock: 1,
  });
  assert.deepEqual(summarizeItemCatalogue([]), {
    total: 0, active: 0, inactive: 0, lowStock: 0,
  });
});

test('sale item index resolves a large synthetic catalogue equivalently to Array.find', () => {
  const items = Array.from({ length: 1000 }, (_, index) => ({
    id: `item-${index}`,
    sku: String(index).padStart(4, '0'),
  }));
  const index = indexSaleItems(items);
  const selected = Array.from({ length: 200 }, (_, position) => `item-${position * 5}`);

  assert.deepEqual(
    selected.map((id) => index.get(id)),
    selected.map((id) => items.find((item) => item.id === id)),
  );
});
