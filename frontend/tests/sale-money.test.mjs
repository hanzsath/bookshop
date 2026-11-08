import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseMoneyToCents,
  formatCents,
  calculateSubtotalCents,
  isValidSaleQuantity,
  isValidPackingCharge,
} from '../src/lib/sale-money.ts';

test('parses valid money values into integer cents', () => {
  assert.equal(parseMoneyToCents('10'), 1000);
  assert.equal(parseMoneyToCents('10.5'), 1050);
  assert.equal(parseMoneyToCents('10.50'), 1050);
  assert.equal(parseMoneyToCents('0.01'), 1);
  assert.equal(parseMoneyToCents(125.75), 12575);
});

test('rejects invalid money formats', () => {
  assert.ok(Number.isNaN(parseMoneyToCents('')));
  assert.ok(Number.isNaN(parseMoneyToCents('-10.00')));
  assert.ok(Number.isNaN(parseMoneyToCents('1.234')));
  assert.ok(Number.isNaN(parseMoneyToCents('10abc')));
  assert.ok(Number.isNaN(parseMoneyToCents('1.')));
  assert.ok(Number.isNaN(parseMoneyToCents('1e3')));
});

test('rejects values exceeding safe integer cents', () => {
  assert.ok(Number.isNaN(parseMoneyToCents('90071992547410.00')));
});

test('formats integer cents as rupee decimals', () => {
  assert.equal(formatCents(1000), '10.00');
  assert.equal(formatCents(105), '1.05');
  assert.equal(formatCents(0), '0.00');
});

test('does not format unsafe cent values', () => {
  assert.equal(formatCents(Number.NaN), '—');
  assert.equal(formatCents(Number.POSITIVE_INFINITY), '—');
});

test('calculates subtotal using integer cents', () => {
  const lines = [
    { item: { sellingPrice: '10.25' }, quantity: 2 },
    { item: { sellingPrice: '5.50' }, quantity: 3 },
  ];

  assert.equal(calculateSubtotalCents(lines), 3700);
});

test('calculates decimal prices without floating-point drift', () => {
  const lines = [
    { item: { sellingPrice: '0.10' }, quantity: 3 },
    { item: { sellingPrice: '0.20' }, quantity: 3 },
  ];

  assert.equal(calculateSubtotalCents(lines), 90);
});

test('returns zero subtotal for an empty sale', () => {
  assert.equal(calculateSubtotalCents([]), 0);
});

test('rejects invalid item prices in subtotal calculation', () => {
  const lines = [
    { item: { sellingPrice: 'invalid' }, quantity: 1 },
  ];

  assert.ok(Number.isNaN(calculateSubtotalCents(lines)));
});

test('accepts valid sale quantities', () => {
  assert.equal(isValidSaleQuantity(1), true);
  assert.equal(isValidSaleQuantity(10), true);
  assert.equal(isValidSaleQuantity(100), true);
});

test('rejects invalid sale quantities', () => {
  assert.equal(isValidSaleQuantity(0), false);
  assert.equal(isValidSaleQuantity(-1), false);
  assert.equal(isValidSaleQuantity(1.5), false);
  assert.equal(isValidSaleQuantity(Number.NaN), false);
  assert.equal(isValidSaleQuantity(Number.MAX_SAFE_INTEGER + 1), false);
});

test('validates packing charges and maximum limit', () => {
  assert.equal(isValidPackingCharge('0', true), true);
  assert.equal(isValidPackingCharge('10.50', true), true);
  assert.equal(isValidPackingCharge('100000.00', true), true);
  assert.equal(isValidPackingCharge('100000.01', true), false);
});

test('rejects invalid packing charges', () => {
  assert.equal(isValidPackingCharge('', true), false);
  assert.equal(isValidPackingCharge('-1', true), false);
  assert.equal(isValidPackingCharge('1.234', true), false);
  assert.equal(isValidPackingCharge('abc', true), false);
});

test('does not require a packing charge when packing is disabled', () => {
  assert.equal(isValidPackingCharge('', false), true);
  assert.equal(isValidPackingCharge('invalid', false), true);
});
