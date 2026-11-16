import test from 'node:test';
import assert from 'node:assert/strict';
import { isStockHistoryMovement } from '../src/lib/stock-history.ts';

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
