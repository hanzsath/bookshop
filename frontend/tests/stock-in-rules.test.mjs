import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { isSupportedStockInResult } from '../src/lib/stock-in-rules.ts';

test('Stock In preview accepts negative, zero, and positive resulting balances', () => {
  for (const [current, added] of [
    [-125, 50], [-125, 100], [-125, 125], [-125, 150], [-125, 1], [0, 50], [100, 50],
  ]) assert.equal(isSupportedStockInResult(current, added), true, `${current} + ${added}`);
});

test('Stock In preview rejects invalid additions and signed integer overflow', () => {
  for (const added of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER]) {
    assert.equal(isSupportedStockInResult(-125, added), false, String(added));
  }
  assert.equal(isSupportedStockInResult(2_147_483_647, 1), false);
  assert.equal(isSupportedStockInResult(-2_147_483_649, 1), false);
});

test('Stock In negative preview remains a warning and no longer blocks the request', async () => {
  const source = await readFile(new URL('../src/pages/StockPage.tsx', import.meta.url), 'utf8');
  assert.match(source, /direction === 'in'\s*\? isSupportedStockInResult\(current, quantity\)/);
  assert.match(source, /adjust\.direction === 'in' && previewQuantity < 0/);
  assert.match(source, /Stock will remain negative after this adjustment\./);
  assert.match(source, /stock-preview--\$\{previewQuantity < 0 \? 'invalid' : 'final'\}/);
});
