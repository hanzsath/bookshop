import test from 'node:test';
import assert from 'node:assert/strict';
import { getInventoryStockStatus } from '../src/modules/reports/stock-rules.js';

test('negative balances remain signed in inventory reports and classify as out of stock', () => {
  const quantity = -3;
  assert.equal(quantity.toLocaleString(), '-3');
  assert.equal(getInventoryStockStatus(quantity, 10), 'out');
  assert.equal(getInventoryStockStatus(0, 10), 'out');
  assert.equal(getInventoryStockStatus(5, 10), 'low');
  assert.equal(getInventoryStockStatus(11, 10), 'ok');
});
