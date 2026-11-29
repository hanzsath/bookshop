import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { Prisma } from '@prisma/client';
import { applyOtherInvoiceInventoryAdjustment } from '../src/modules/other-invoices/inventory-adjustment.js';

const itemId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const threshold = 10;

function fixture(startingQuantity: number, inventoryExists = true, targetItemId = itemId) {
  const state = { quantity: startingQuantity, exists: inventoryExists };
  const updateCalls: unknown[] = [];
  const movements: Array<Record<string, unknown>> = [];
  const alerts: Array<{ quantity: number; threshold: number; resolved: boolean }> = [];
  const tx = {
    inventory: {
      async updateMany(args: any) {
        updateCalls.push(args);
        if (!state.exists || args.where.itemId !== targetItemId) return { count: 0 };
        const delta = args.data.quantity.increment ?? -args.data.quantity.decrement;
        state.quantity += delta;
        return { count: 1 };
      },
      async findUniqueOrThrow() {
        if (!state.exists) throw new Error('inventory missing');
        return { itemId: targetItemId, quantity: state.quantity, lowStockThreshold: threshold };
      },
    },
    stockMovement: {
      async create({ data }: any) { movements.push(data); return data; },
    },
    stockAlert: {
      async updateMany({ where, data }: any) {
        const unresolved = alerts.filter((alert) => !alert.resolved && where.itemId === itemId);
        for (const alert of unresolved) alert.resolved = true;
        return { count: unresolved.length, data };
      },
    },
    async $executeRaw(_strings: TemplateStringsArray, ...values: unknown[]) {
      const [requestedItemId, quantity, currentThreshold] = values as [string, number, number];
      if (requestedItemId === targetItemId && !alerts.some((alert) => !alert.resolved)) {
        alerts.push({ quantity, threshold: currentThreshold, resolved: false });
        return 1;
      }
      return 0;
    },
  } as unknown as Prisma.TransactionClient;
  return { tx, state, updateCalls, movements, alerts };
}

function adjustment(quantityDelta: number, overrides: Record<string, unknown> = {}) {
  return {
    itemId,
    quantityDelta,
    reason: 'sale' as const,
    referenceId: 'invoice-id',
    createdBy: 'user-id',
    note: 'Mock Other Invoice',
    ...overrides,
  };
}

test('atomic invoice deductions allow sufficient, insufficient, zero, and already-negative stock', async () => {
  for (const [starting, requested, expected] of [
    [100, 20, 80],
    [10, 15, -5],
    [0, 10, -10],
    [-10, 5, -15],
  ] as const) {
    const fixtureState = fixture(starting);
    const updated = await applyOtherInvoiceInventoryAdjustment(
      fixtureState.tx,
      adjustment(-requested),
    );
    assert.equal(updated, true);
    assert.equal(fixtureState.state.quantity, expected);
    assert.deepEqual(fixtureState.updateCalls, [{
      where: { itemId },
      data: { quantity: { decrement: requested } },
    }]);
    assert.deepEqual(fixtureState.movements, [{
      itemId,
      quantityDelta: -requested,
      reason: 'sale',
      referenceId: 'invoice-id',
      createdBy: 'user-id',
      note: 'Mock Other Invoice',
    }]);
  }
});

test('mixed-stock invoice lines adjust independently in one caller transaction', async () => {
  const secondItemId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const first = fixture(100);
  const second = fixture(0, true, secondItemId);

  await Promise.all([
    applyOtherInvoiceInventoryAdjustment(first.tx, adjustment(-20)),
    applyOtherInvoiceInventoryAdjustment(second.tx, adjustment(-10, { itemId: secondItemId })),
  ]);

  assert.equal(first.state.quantity, 80);
  assert.equal(second.state.quantity, -10);
  assert.equal(first.movements[0].quantityDelta, -20);
  assert.equal(second.movements[0].quantityDelta, -10);
});

test('positive stock adjustments receive stock from negative balances and preserve movement reasons', async () => {
  const fixtureState = fixture(-20);
  const updated = await applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(100, {
    reason: 'other_invoice_edit',
    note: 'Edited mock invoice',
  }));
  assert.equal(updated, true);
  assert.equal(fixtureState.state.quantity, 80);
  assert.deepEqual(fixtureState.movements[0], {
    itemId,
    quantityDelta: 100,
    reason: 'other_invoice_edit',
    referenceId: 'invoice-id',
    createdBy: 'user-id',
    note: 'Edited mock invoice',
  });
});

test('invoice edit deltas increase for quantity decreases and decrease for quantity increases', async () => {
  for (const [current, delta, expected] of [
    [-10, -5, -15],
    [-15, 10, -5],
    [5, -8, -3],
  ] as const) {
    const fixtureState = fixture(current);
    await applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(delta, {
      reason: 'other_invoice_edit',
    }));
    assert.equal(fixtureState.state.quantity, expected);
    assert.equal(fixtureState.movements[0].quantityDelta, delta);
  }
});

test('negative stock synchronizes low-stock alerts using the resulting signed quantity', async () => {
  const fixtureState = fixture(0);
  await applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(-10));
  assert.deepEqual(fixtureState.alerts, [{ quantity: -10, threshold, resolved: false }]);

  await applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(21, {
    reason: 'other_invoice_edit',
  }));
  assert.equal(fixtureState.state.quantity, 11);
  assert.equal(fixtureState.alerts[0].resolved, true);
});

test('missing inventory does not create a movement or alert', async () => {
  const fixtureState = fixture(0, false);
  assert.equal(await applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(-1)), false);
  assert.equal(fixtureState.movements.length, 0);
  assert.equal(fixtureState.alerts.length, 0);
});

test('invalid internal deltas are rejected before inventory mutation', async () => {
  const fixtureState = fixture(0);
  for (const delta of [0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(delta)),
      /non-zero safe integer/,
    );
  }
  assert.equal(fixtureState.updateCalls.length, 0);
  assert.equal(fixtureState.movements.length, 0);
});

test('mock concurrent deductions apply atomic deltas without a stock availability predicate', async () => {
  const fixtureState = fixture(1);
  await Promise.all([
    applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(-2)),
    applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(-2, { referenceId: 'invoice-two' })),
  ]);
  assert.equal(fixtureState.state.quantity, -3);
  assert.equal(fixtureState.movements.length, 2);
  assert.ok(fixtureState.updateCalls.every((call) => !('quantity' in (call as { where: object }).where)));
});

test('caller transaction rollback can undo adjustment and movement together in a mock transaction', async () => {
  const fixtureState = fixture(0);
  const before = { quantity: fixtureState.state.quantity, movements: [...fixtureState.movements] };
  await assert.rejects(async () => {
    try {
      await applyOtherInvoiceInventoryAdjustment(fixtureState.tx, adjustment(-10));
      throw new Error('later invoice write failed');
    } catch (error) {
      fixtureState.state.quantity = before.quantity;
      fixtureState.movements.splice(0, fixtureState.movements.length, ...before.movements);
      fixtureState.alerts.splice(0);
      throw error;
    }
  }, /later invoice write failed/);
  assert.equal(fixtureState.state.quantity, 0);
  assert.equal(fixtureState.movements.length, 0);
});

test('routes retain invoice eligibility, transaction locks, and void-once protection without stock floors', async () => {
  const routes = await readFile(new URL('../src/modules/other-invoices/routes.ts', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8');
  const inventoryDefinition = schema.match(/CREATE TABLE inventory \(([\s\S]*?)\n\);/i)?.[1] ?? '';

  assert.match(routes, /items: z\.array\([\s\S]*?quantity: z\.number\(\)\.int\(\)\.positive\(\)\.max\(1000000\)/);
  assert.match(routes, /authorize\('other-invoices:create'\)[\s\S]*?validate\(CreateOtherInvoiceSchema\)/);
  assert.match(routes, /SELECT id[\s\S]*?FROM public\.items[\s\S]*?is_active = TRUE[\s\S]*?FOR SHARE/);
  assert.match(routes, /SELECT item_id[\s\S]*?FROM public\.inventory[\s\S]*?FOR UPDATE/);
  assert.match(routes, /applyOtherInvoiceInventoryAdjustment\(tx, \{[\s\S]*?quantityDelta: -line\.quantity/);
  assert.match(routes, /isolationLevel: Prisma\.TransactionIsolationLevel\.RepeatableRead/);
  assert.match(routes, /isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
  assert.match(routes, /SELECT id, status, invoice_number AS "invoiceNumber"[\s\S]*?FOR UPDATE/);
  assert.match(routes, /if \(invoice\.status === 'void'\)[\s\S]*?already been voided/);
  assert.match(routes, /data: \{\s*quantity: \{ increment: line\.quantity \}/);
  assert.doesNotMatch(routes, /quantity:\s*\{\s*gte:/);
  assert.match(inventoryDefinition, /quantity INTEGER NOT NULL DEFAULT 0/);
  assert.doesNotMatch(inventoryDefinition, /quantity[^,\n]*CHECK|CHECK[^\n]*quantity/i);
});
