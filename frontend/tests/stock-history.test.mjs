import test from 'node:test';
import assert from 'node:assert/strict';
import { isStockHistoryMovement, loadStockMovementPages } from '../src/lib/stock-history.ts';

function movement(reason, quantityDelta, referenceId = null) {
  return { reason, quantityDelta, referenceId };
}

test('stock history excludes sales, sale edits, and other linked movements', () => {
  assert.equal(isStockHistoryMovement(movement('sale', -3, 'sale-id')), false);
  assert.equal(isStockHistoryMovement(movement('sale_edit', -2, 'sale-id')), false);
  assert.equal(isStockHistoryMovement(movement('other_invoice_edit', -2, 'invoice-id')), false);
  assert.equal(isStockHistoryMovement(movement('adjustment', -1, 'linked-id')), false);
});

test('stock history includes manual movements and inventory-restoring void reversals', () => {
  assert.equal(isStockHistoryMovement(movement('purchase', 50)), true);
  assert.equal(isStockHistoryMovement(movement('adjustment', -5)), true);
  assert.equal(isStockHistoryMovement(movement('void_reversal', 20, 'sale-id')), true);
});

test('stock history ignores zero-quantity records', () => {
  assert.equal(isStockHistoryMovement(movement('adjustment', 0)), false);
});

test('history loads all pages and preserves records beyond the former 500-row limit', async () => {
  const pages = [
    Array.from({ length: 500 }, (_, index) => ({ id: `id-${index}`, value: index })),
    [{ id: 'id-500', value: 500 }, { id: 'id-501', value: 501 }, { id: 'id-502', value: 502 }],
  ];
  const requested = [];
  const rows = await loadStockMovementPages(async (cursor) => {
    requested.push(cursor);
    return pages[requested.length - 1];
  }, 500);
  assert.equal(rows.length, 503);
  assert.deepEqual(rows.slice(-3).map(({ value }) => value), [500, 501, 502]);
  assert.deepEqual(requested, [undefined, 'id-499']);
});

test('history pagination rejects malformed pages and repeated cursors instead of showing partial data', async () => {
  await assert.rejects(() => loadStockMovementPages(async () => ({ movements: null })), /response was incomplete/);
  await assert.rejects(() => loadStockMovementPages(async () => [{ id: 'same' }], 1), /could not continue/);
});

test('history pagination reports an explicit bound instead of silently truncating', async () => {
  await assert.rejects(
    () => loadStockMovementPages(async () => [{ id: 'a' }, { id: 'b' }], 2, 1),
    /exceeds the 1-record display limit/,
  );
});
