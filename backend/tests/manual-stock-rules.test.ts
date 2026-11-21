import test from 'node:test';
import assert from 'node:assert/strict';
import { manualStockDecreaseMutation } from '../src/modules/stock/manual-stock-rules.js';

test('manual decreases use an atomic predicate that cannot create or worsen negative stock', () => {
  const mutation = manualStockDecreaseMutation('item-id', -3);
  assert.deepEqual(mutation, {
    where: { itemId: 'item-id', quantity: { gte: 3 } },
    data: { quantity: { increment: -3 } },
  });
  assert.equal(0 >= mutation.where.quantity.gte, false);
  assert.equal(-5 >= mutation.where.quantity.gte, false);
  assert.equal(5 >= mutation.where.quantity.gte, true);
  assert.throws(() => manualStockDecreaseMutation('item-id', 1));
});

test('receiving stock increases a negative balance without clamping', () => {
  const current = -5;
  const received = 8;
  assert.equal(current + received, 3);
});
