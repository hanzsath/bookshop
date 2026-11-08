
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateSaleTotals,
  getStockShortages,
  getStudentBillingDisabledItems,
  packingChargeSchema,
} from '../src/modules/sales/sale-rules.js';

test('packing charge accepts valid amounts', () => {
  for (const value of [0, 12.34, 100000, '25.50']) {
    assert.equal(
      packingChargeSchema.safeParse(value).success,
      true,
      `Expected ${value} to be valid`,
    );
  }
});

test('packing charge rejects negative amounts', () => {
  assert.equal(packingChargeSchema.safeParse(-0.01).success, false);
});

test('packing charge rejects amounts above Rs. 100,000', () => {
  assert.equal(packingChargeSchema.safeParse(100000.01).success, false);
});

test('packing charge rejects more than two decimal places', () => {
  assert.equal(packingChargeSchema.safeParse(12.345).success, false);
});

test('packing charge rejects non-finite values', () => {
  assert.equal(packingChargeSchema.safeParse(Infinity).success, false);
  assert.equal(packingChargeSchema.safeParse(NaN).success, false);
});

test('packing charge allows omitted value', () => {
  assert.equal(packingChargeSchema.safeParse(undefined).success, true);
});

test('Student Billing returns only disabled items', () => {
  const items = [
    { sku: 'BOOK-001', studentBillingEnabled: true },
    { sku: 'BOOK-002', studentBillingEnabled: false },
    { sku: 'BOOK-003', studentBillingEnabled: true },
    { sku: 'BOOK-004', studentBillingEnabled: false },
  ];

  assert.deepEqual(
    getStudentBillingDisabledItems(items).map((item) => item.sku),
    ['BOOK-002', 'BOOK-004'],
  );
});

test('Student Billing returns an empty array when all items are enabled', () => {
  assert.deepEqual(
    getStudentBillingDisabledItems([
      { studentBillingEnabled: true },
      { studentBillingEnabled: true },
    ]),
    [],
  );
});

test('stock check detects insufficient inventory', () => {
  const items = [
    {
      id: 'item-1',
      sku: 'BOOK-001',
      nameEn: 'Book One',
      nameSi: 'පොත එක',
      inventory: { quantity: 5 },
    },
    {
      id: 'item-2',
      sku: 'BOOK-002',
      nameEn: 'Book Two',
      nameSi: 'පොත දෙක',
      inventory: { quantity: 2 },
    },
  ];

  const requested = new Map([
    ['item-1', 5],
    ['item-2', 4],
  ]);

  assert.deepEqual(
    getStockShortages(items, requested),
    [
      {
        itemId: 'item-2',
        sku: 'BOOK-002',
        nameEn: 'Book Two',
        nameSi: 'පොත දෙක',
        available: 2,
        requested: 4,
      },
    ],
  );
});

test('stock check treats missing inventory as zero', () => {
  const items = [
    {
      id: 'item-1',
      sku: 'BOOK-001',
      nameEn: 'Book One',
      nameSi: 'පොත එක',
      inventory: null,
    },
  ];

  assert.deepEqual(
    getStockShortages(items, new Map([['item-1', 1]])),
    [
      {
        itemId: 'item-1',
        sku: 'BOOK-001',
        nameEn: 'Book One',
        nameSi: 'පොත එක',
        available: 0,
        requested: 1,
      },
    ],
  );
});

test('stock check does not report sufficient inventory as shortage', () => {
  const items = [
    {
      id: 'item-1',
      sku: 'BOOK-001',
      nameEn: 'Book One',
      nameSi: 'පොත එක',
      inventory: { quantity: 10 },
    },
  ];

  assert.deepEqual(
    getStockShortages(items, new Map([['item-1', 3]])),
    [],
  );
});

test('sale totals calculate line totals, subtotal and packing charge', () => {
  const result = calculateSaleTotals(
    [
      { unitPrice: 12.34, quantity: 3 },
      { unitPrice: 25.50, quantity: 2 },
    ],
    10.25,
  );

  assert.deepEqual(result, {
    lineTotals: [37.02, 51],
    subtotal: 88.02,
    grandTotal: 98.27,
  });
});

test('sale totals handle an empty line list', () => {
  assert.deepEqual(
    calculateSaleTotals([], 25.50),
    {
      lineTotals: [],
      subtotal: 0,
      grandTotal: 25.5,
    },
  );
});
