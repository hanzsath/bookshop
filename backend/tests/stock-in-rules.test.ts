import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  calculateStockInResult,
  MAX_INVENTORY_QUANTITY,
  MIN_INVENTORY_QUANTITY,
} from '../src/modules/stock/stock-in-rules.js';

test('Stock In accepts receipts that remain negative, reach zero, or become positive', () => {
  for (const [current, added, expected] of [
    [-125, 50, -75],
    [-125, 100, -25],
    [-125, 125, 0],
    [-125, 150, 25],
    [-125, 1, -124],
    [0, 50, 50],
    [100, 50, 150],
  ]) {
    assert.equal(calculateStockInResult(current, added), expected);
  }
});

test('Stock In rejects nonpositive, fractional, invalid, unsafe, and overflowing quantities', () => {
  for (const added of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER]) {
    assert.equal(calculateStockInResult(-125, added), null, String(added));
  }
  assert.equal(calculateStockInResult(MAX_INVENTORY_QUANTITY, 1), null);
  assert.equal(calculateStockInResult(MIN_INVENTORY_QUANTITY - 1, 1), null);
  assert.equal(calculateStockInResult(0, MAX_INVENTORY_QUANTITY + 1), null);
});

test('Stock In route checks the locked current value before its atomic increment', async () => {
  const route = await readFile(new URL('../src/modules/stock/routes.ts', import.meta.url), 'utf8');
  const increaseBranch = route.slice(route.indexOf("} else if (input.quantityDelta > 0)"), route.indexOf('} else {', route.indexOf("} else if (input.quantityDelta > 0)")));
  assert.match(route, /authorize\('stock:adjust'\)/);
  assert.match(route, /quantityDelta:\s*z\.number\(\)\.int\(\)/);
  assert.doesNotMatch(route, /quantityDelta:\s*z\.coerce\.number/);
  assert.match(route, /prisma\.\$transaction\(async \(tx\)/);
  assert.ok(increaseBranch.indexOf('tx.inventory.upsert') < increaseBranch.indexOf('calculateStockInResult'));
  assert.ok(increaseBranch.indexOf('calculateStockInResult') < increaseBranch.indexOf('tx.inventory.update('));
  assert.match(route, /quantityDelta,\s*reason,\s*note:/);
  assert.match(route, /syncStockAlert\(tx, inv\)/);
  assert.match(route, /tx\.auditLog\.create/);
});
