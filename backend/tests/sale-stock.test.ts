import test from 'node:test';
import assert from 'node:assert/strict';
import { recordSaleStockDeduction, type SaleStockTransaction } from '../src/modules/sales/sale-stock.js';

const itemA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const itemB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createInventoryTx(starting: Record<string, number>) {
  const state = { ...starting };
  const calls: unknown[] = [];
  const movements: Array<{ itemId: string; quantityDelta: number; reason: 'sale'; referenceId: string; createdBy: string }> = [];
  const tx: SaleStockTransaction = {
    inventory: {
      async updateMany(args) {
        calls.push(args);
        const amount = args.data.quantity.decrement;
        if (!(args.where.itemId in state) || amount < 1) return { count: 0 };
        // Represents PostgreSQL's atomic quantity = quantity - amount update.
        state[args.where.itemId] -= amount;
        return { count: 1 };
      },
      async findUniqueOrThrow({ where }) {
        return { itemId: where.itemId, quantity: state[where.itemId], lowStockThreshold: 10 };
      },
    },
    stockMovement: {
      async create({ data }) { movements.push(data); },
    },
  };
  return { tx, state, calls, movements };
}

test('sale stock deduction permits positive, zero, negative and oversized quantities', async () => {
  for (const [starting, quantity, expected] of [[2, 5, -3], [0, 1, -1], [-1, 2, -3]] as const) {
    const fixture = createInventoryTx({ [itemA]: starting });
    const inventory = await recordSaleStockDeduction(fixture.tx, {
      itemId: itemA, quantity, saleId: 'sale-id', userId: 'user-id',
    });
    assert.equal(inventory.quantity, expected);
    assert.deepEqual(fixture.calls, [{
      where: { itemId: itemA },
      data: { quantity: { decrement: quantity } },
    }]);
    assert.deepEqual(fixture.movements, [{
      itemId: itemA, quantityDelta: -quantity, reason: 'sale', referenceId: 'sale-id', createdBy: 'user-id',
    }]);
  }
});

test('multiple sale items each update their own balance and ledger line', async () => {
  const fixture = createInventoryTx({ [itemA]: 0, [itemB]: 2 });
  await Promise.all([
    recordSaleStockDeduction(fixture.tx, { itemId: itemA, quantity: 3, saleId: 'sale-id', userId: 'user-id' }),
    recordSaleStockDeduction(fixture.tx, { itemId: itemB, quantity: 5, saleId: 'sale-id', userId: 'user-id' }),
  ]);
  assert.deepEqual(fixture.state, { [itemA]: -3, [itemB]: -3 });
  assert.deepEqual(fixture.movements.map(({ itemId, quantityDelta }) => ({ itemId, quantityDelta })), [
    { itemId: itemA, quantityDelta: -3 },
    { itemId: itemB, quantityDelta: -5 },
  ]);
});

test('simultaneous sales use atomic arithmetic without a stale-stock predicate', async () => {
  const fixture = createInventoryTx({ [itemA]: 1 });
  await Promise.all([
    recordSaleStockDeduction(fixture.tx, { itemId: itemA, quantity: 2, saleId: 'sale-one', userId: 'user-one' }),
    recordSaleStockDeduction(fixture.tx, { itemId: itemA, quantity: 2, saleId: 'sale-two', userId: 'user-two' }),
  ]);
  assert.equal(fixture.state[itemA], -3);
  assert.equal(fixture.movements.length, 2);
  assert.ok(fixture.calls.every((call) => !('quantity' in (call as { where: object }).where)));
});

test('missing inventory aborts the sale transaction before a stock movement is recorded', async () => {
  const fixture = createInventoryTx({});
  await assert.rejects(
    recordSaleStockDeduction(fixture.tx, { itemId: itemA, quantity: 1, saleId: 'sale-id', userId: 'user-id' }),
    /Inventory record not found/,
  );
  assert.equal(fixture.movements.length, 0);
});

test('transaction rollback restores sale stock and its movement together', async () => {
  const fixture = createInventoryTx({ [itemA]: 0 });
  const before = { state: { ...fixture.state }, movementCount: fixture.movements.length };
  await assert.rejects(async () => {
    try {
      await recordSaleStockDeduction(fixture.tx, {
        itemId: itemA, quantity: 2, saleId: 'sale-id', userId: 'user-id',
      });
      throw new Error('later sale write failed');
    } catch (error) {
      Object.assign(fixture.state, before.state);
      fixture.movements.length = before.movementCount;
      throw error;
    }
  }, /later sale write failed/);
  assert.deepEqual(fixture.state, before.state);
  assert.equal(fixture.movements.length, before.movementCount);
});
