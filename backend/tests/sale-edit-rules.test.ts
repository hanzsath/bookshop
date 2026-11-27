import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSaleEditAllowed,
  assertStudentIdentityAvailable,
  getSaleEditInventoryAdjustments,
  getSaleEditRevision,
  resolveSaleEditItemSnapshot,
  SaleEditValidationError,
  UpdateSaleSchema,
} from '../src/modules/sales/sale-edit-rules.js';
import { reconcileSaleEditInventory } from '../src/modules/sales/sale-edit-transaction.js';
import { persistSaleEdit } from '../src/modules/sales/sale-edit-persistence.js';
import type { Prisma } from '@prisma/client';

const itemA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const itemB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const revision = 'a'.repeat(64);

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    expectedRevision: revision,
    packingCharge: 0,
    items: [{ itemId: itemA, quantity: 1, unitPrice: 12.34 }],
    ...overrides,
  };
}

test('sale edit schema rejects malformed, empty, and invalid-precision lines', () => {
  assert.equal(UpdateSaleSchema.safeParse(validBody()).success, true);
  assert.equal(UpdateSaleSchema.safeParse(validBody({ items: [] })).success, false);
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({
      items: [{ itemId: 'not-an-uuid', quantity: 1, unitPrice: 1 }],
    })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({
      items: [{ itemId: itemA, quantity: 0, unitPrice: 1 }],
    })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({
      items: [{ itemId: itemA, quantity: 1.5, unitPrice: 1 }],
    })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({
      items: [{ itemId: itemA, quantity: 1, unitPrice: -0.01 }],
    })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({
      items: [{ itemId: itemA, quantity: 1, unitPrice: 1.234 }],
    })).success,
    false,
  );
});

test('sale edit schema validates student identifiers and packing charges', () => {
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({ studentNumber: '  ' })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({ studentNumber: 'x'.repeat(51) })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({ barcode: 'x'.repeat(101) })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({ fullName: 'x'.repeat(201) })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({ packingCharge: 10.001 })).success,
    false,
  );
  assert.equal(
    UpdateSaleSchema.safeParse(validBody({ notes: 12 })).success,
    false,
  );
});

test('inventory adjustment planner covers increases, decreases, replacements, and removals', () => {
  assert.deepEqual(
    getSaleEditInventoryAdjustments(
      [{ itemId: itemA, quantity: 3 }],
      [{ itemId: itemA, quantity: 5 }],
    ),
    [{ itemId: itemA, quantityDelta: 2 }],
  );
  assert.deepEqual(
    getSaleEditInventoryAdjustments(
      [{ itemId: itemA, quantity: 5 }],
      [{ itemId: itemA, quantity: 2 }],
    ),
    [{ itemId: itemA, quantityDelta: -3 }],
  );
  assert.deepEqual(
    getSaleEditInventoryAdjustments(
      [{ itemId: itemA, quantity: 2 }],
      [{ itemId: itemB, quantity: 4 }],
    ),
    [
      { itemId: itemA, quantityDelta: -2 },
      { itemId: itemB, quantityDelta: 4 },
    ],
  );
  assert.deepEqual(
    getSaleEditInventoryAdjustments(
      [{ itemId: itemA, quantity: 2 }],
      [],
    ),
    [{ itemId: itemA, quantityDelta: -2 }],
  );
});

test('sale edit rejects voided sales and stale revisions', () => {
  assert.throws(
    () => assertSaleEditAllowed('void', revision, revision),
    (error: unknown) =>
      error instanceof SaleEditValidationError && error.status === 400,
  );
  assert.throws(
    () => assertSaleEditAllowed('completed', 'b'.repeat(64), revision),
    (error: unknown) =>
      error instanceof SaleEditValidationError && error.status === 409,
  );
  assert.doesNotThrow(() =>
    assertSaleEditAllowed('completed', revision, revision),
  );
});

test('student uniqueness checks stay scoped to the company and exclude the current student', async () => {
  const queries: unknown[] = [];
  await assertStudentIdentityAvailable({
    student: {
      async findFirst(args) {
        queries.push(args);
        return null;
      },
    },
  }, {
    companyId: 'company-id',
    studentId: 'student-id',
    studentNumber: '0012',
  });
  assert.deepEqual(queries[0], {
    where: {
      companyId: 'company-id',
      id: { not: 'student-id' },
      studentNumber: '0012',
    },
    select: { id: true },
  });
  assert.equal('barcode' in (queries[0] as { where: Record<string, unknown> }).where, false);

  await assert.rejects(
    assertStudentIdentityAvailable({
      student: {
        async findFirst() { return { id: 'another-student' }; },
      },
    }, {
      companyId: 'company-id',
      studentId: 'student-id',
      studentNumber: '0012',
    }),
    (error: unknown) =>
      error instanceof SaleEditValidationError && error.status === 409,
  );
});

test('sale edit permits a reused barcode when the student number is unique', async () => {
  await assert.doesNotReject(() => assertStudentIdentityAvailable({
    student: {
      async findFirst() { return null; },
    },
  }, {
    companyId: 'company-id',
    studentId: 'student-id',
    studentNumber: '0012',
  }));
});

test('sale edit revision is stable for item order but changes with saved state', () => {
  const base = {
    id: 'sale-id',
    companyId: 'company-id',
    studentId: 'student-id',
    status: 'completed',
    subtotal: '12.34',
    packingCharge: '0',
    grandTotal: '12.34',
    notes: null,
    student: { studentNumber: '0012', barcode: null, fullName: 'Student' },
    items: [
      {
        itemId: itemA,
        quantity: 1,
        unitPrice: '12.34',
        unitMarketPrice: null,
        unitCost: '5.00',
        lineTotal: '12.34',
      },
    ],
  };
  assert.equal(getSaleEditRevision(base), getSaleEditRevision({ ...base }));
  assert.notEqual(
    getSaleEditRevision(base),
    getSaleEditRevision({
      ...base,
      student: { ...base.student, studentNumber: '0013' },
    }),
  );
});

test('existing item cost and market snapshots are preserved unless market price is explicit', () => {
  const catalog = {
    id: itemA,
    costPrice: '99.00',
    marketPrice: '120.00',
  };
  const existing = {
    unitCost: '5.00',
    unitMarketPrice: '8.00',
  };

  assert.deepEqual(
    resolveSaleEditItemSnapshot(catalog, { unitPrice: 10 }, existing),
    {
      itemId: itemA,
      unitPrice: 10,
      unitCost: 5,
      unitMarketPrice: 8,
    },
  );
  assert.deepEqual(
    resolveSaleEditItemSnapshot(
      catalog,
      { unitPrice: 10, marketPrice: 11 },
      existing,
    ),
    {
      itemId: itemA,
      unitPrice: 10,
      unitCost: 5,
      unitMarketPrice: 11,
    },
  );
  assert.deepEqual(
    resolveSaleEditItemSnapshot(catalog, { unitPrice: 10, marketPrice: null }, existing),
    {
      itemId: itemA,
      unitPrice: 10,
      unitCost: 5,
      unitMarketPrice: null,
    },
  );
});

test('new sale item snapshots default to current catalogue cost and market prices', () => {
  assert.deepEqual(
    resolveSaleEditItemSnapshot(
      { id: itemB, costPrice: '6.25', marketPrice: '12.50' },
      { unitPrice: 10 },
    ),
    {
      itemId: itemB,
      unitPrice: 10,
      unitCost: 6.25,
      unitMarketPrice: 12.5,
    },
  );
});

test('sale edit reconciliation atomically deducts into negative stock and records sale_edit movements', async () => {
  const calls: Array<{ where: unknown; data: unknown }> = [];
  const movements: Array<{ itemId: string; quantityDelta: number; reason: string }> = [];
  const stock = { [itemA]: -2, [itemB]: 1 };
  const tx = {
    inventory: {
      async updateMany(args: { where: unknown; data: unknown }) {
        calls.push(args);
        const itemId = (args.where as { itemId: string }).itemId;
        const quantity = (args.data as { quantity: { decrement?: number; increment?: number } }).quantity;
        stock[itemId] += quantity.increment ?? -(quantity.decrement ?? 0);
        return { count: 1 };
      },
    },
    stockMovement: {
      async create({ data }: { data: typeof movements[number] }) {
        movements.push(data);
      },
    },
  };

  await reconcileSaleEditInventory(
    tx,
    [
      { itemId: itemA, quantityDelta: 2 },
      { itemId: itemB, quantityDelta: -3 },
    ],
    'sale-id',
    'user-id',
  );

  assert.deepEqual(calls, [
    {
      where: { itemId: itemA },
      data: { quantity: { decrement: 2 } },
    },
    {
      where: { itemId: itemB },
      data: { quantity: { increment: 3 } },
    },
  ]);
  assert.deepEqual(movements, [
    { itemId: itemA, quantityDelta: -2, reason: 'sale_edit', referenceId: 'sale-id', createdBy: 'user-id' },
    { itemId: itemB, quantityDelta: 3, reason: 'sale_edit', referenceId: 'sale-id', createdBy: 'user-id' },
  ]);
  assert.deepEqual(stock, { [itemA]: -4, [itemB]: 4 });
});

test('sale edit rejects a missing inventory row without recording a movement', async () => {
  let movements = 0;
  const tx = {
    inventory: {
      async updateMany() { return { count: 0 }; },
    },
    stockMovement: {
      async create() { movements += 1; },
    },
  };

  await assert.rejects(
    reconcileSaleEditInventory(
      tx,
      [{ itemId: itemA, quantityDelta: 2 }],
      'sale-id',
      'user-id',
    ),
    (error: unknown) => {
      assert.equal((error as { status: number }).status, 409);
      assert.match((error as Error).message, /Inventory record not found/);
      return true;
    },
  );
  assert.equal(movements, 0);
});

test('item replacement returns removed stock, deducts replacement stock, and leaves payments untouched', async () => {
  const state = {
    inventory: { [itemA]: 0, [itemB]: 5 },
    stockMovements: [] as Array<{ itemId: string; quantityDelta: number; reason: string }>,
    student: { studentNumber: '0012', barcode: null, fullName: 'Before' },
    sale: { subtotal: 10, packingCharge: 0, grandTotal: 10, notes: null },
    saleItems: [{ itemId: itemA, quantity: 2 }],
    auditLogs: [] as unknown[],
    payments: [{ id: 'payment-1', amount: '10.00' }],
  };
  const tx = makePersistenceTx(state);

  await persistSaleEdit(tx as unknown as Prisma.TransactionClient, {
    saleId: 'sale-id',
    studentId: 'student-id',
    saleNumber: 'INV-1',
    userId: 'user-id',
    student: { studentNumber: '0013', barcode: 'BC-13', fullName: 'After' },
    sale: { subtotal: 20, packingCharge: 0, grandTotal: 20, notes: null },
    lines: [{
      itemId: itemB,
      quantity: 1,
      unitCost: 5,
      unitMarketPrice: null,
      unitPrice: 20,
      lineTotal: 20,
    }],
    adjustments: [
      { itemId: itemA, quantityDelta: -2 },
      { itemId: itemB, quantityDelta: 1 },
    ],
    auditDetails: { before: {}, after: {} },
  });

  assert.deepEqual(state.inventory, { [itemA]: 2, [itemB]: 4 });
  assert.deepEqual(
    state.saleItems.map((line) => ({
      saleId: line.saleId,
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice: String(line.unitPrice),
      lineTotal: String(line.lineTotal),
    })),
    [{
      saleId: 'sale-id',
      itemId: itemB,
      quantity: 1,
      unitPrice: '20',
      lineTotal: '20',
    }],
  );
  assert.deepEqual(state.student, {
    studentNumber: '0013',
    barcode: 'BC-13',
    fullName: 'After',
  });
  assert.deepEqual(state.payments, [{ id: 'payment-1', amount: '10.00' }]);
});

test('sale edit transaction rollback restores inventory, sale, student, audit, and payment state', async () => {
  const state = {
    inventory: { [itemA]: 1 },
    stockMovements: [] as unknown[],
    student: { studentNumber: '0012', barcode: null, fullName: 'Before' },
    sale: { subtotal: 10, packingCharge: 0, grandTotal: 10, notes: null },
    saleItems: [{ itemId: itemA, quantity: 1 }],
    auditLogs: [] as unknown[],
    payments: [{ id: 'payment-1', amount: '10.00' }],
  };
  const original = structuredClone(state);

  await assert.rejects(async () => {
    await runMockTransaction(state, async (tx) => {
      await persistSaleEdit(tx as unknown as Prisma.TransactionClient, {
        saleId: 'sale-id',
        studentId: 'student-id',
        saleNumber: 'INV-1',
        userId: 'user-id',
        student: { studentNumber: '0013', barcode: null, fullName: 'After' },
        sale: { subtotal: 20, packingCharge: 0, grandTotal: 20, notes: null },
        lines: [{
          itemId: itemA,
          quantity: 2,
          unitCost: 5,
          unitMarketPrice: null,
          unitPrice: 10,
          lineTotal: 20,
        }],
        adjustments: [{ itemId: itemA, quantityDelta: 1 }],
        auditDetails: { before: {}, after: {} },
      });
    }, true);
  }, /audit failure/);
  assert.deepEqual(state, original);
});

test('sale edit transaction rollback restores state when atomic stock alert insertion fails', async () => {
  const state = {
    inventory: { [itemA]: 1 },
    stockMovements: [] as unknown[],
    student: { studentNumber: '0012', barcode: null, fullName: 'Before' },
    sale: { subtotal: 10, packingCharge: 0, grandTotal: 10, notes: null },
    saleItems: [{ itemId: itemA, quantity: 1 }],
    auditLogs: [] as unknown[],
    payments: [{ id: 'payment-1', amount: '10.00' }],
  };
  const original = structuredClone(state);

  await assert.rejects(
    runMockTransaction(state, async (tx) => persistSaleEdit(tx as unknown as Prisma.TransactionClient, {
      saleId: 'sale-id',
      studentId: 'student-id',
      saleNumber: 'INV-1',
      userId: 'user-id',
      student: { studentNumber: '0013', barcode: null, fullName: 'After' },
      sale: { subtotal: 20, packingCharge: 0, grandTotal: 20, notes: null },
      lines: [{
        itemId: itemA,
        quantity: 2,
        unitCost: 5,
        unitMarketPrice: null,
        unitPrice: 10,
        lineTotal: 20,
      }],
      adjustments: [{ itemId: itemA, quantityDelta: 1 }],
      auditDetails: { before: {}, after: {} },
    }), false, true),
    /stock alert insert failure/,
  );

  assert.deepEqual(state, original);
});

function makePersistenceTx(state: {
  inventory: Record<string, number>;
  stockMovements: Array<{ itemId: string; quantityDelta: number; reason: string }>;
  student: { studentNumber: string; barcode: string | null; fullName: string };
  sale: { subtotal: number; packingCharge: number; grandTotal: number; notes: string | null };
  saleItems: Array<Record<string, unknown>>;
  auditLogs: unknown[];
  payments: Array<{ id: string; amount: string }>;
}, failAudit = false, failAlertInsert = false) {
  return {
    async $executeRaw() {
      if (failAlertInsert) throw new Error('stock alert insert failure');
      return 1;
    },
    inventory: {
      async updateMany(args: {
        where: { itemId: string; quantity?: { gte: number } };
        data: { quantity: { decrement?: number; increment?: number } };
      }) {
        const quantity = state.inventory[args.where.itemId];
        if (quantity === undefined || (args.where.quantity && quantity < args.where.quantity.gte)) {
          return { count: 0 };
        }
        state.inventory[args.where.itemId] =
          quantity - (args.data.quantity.decrement ?? 0) +
          (args.data.quantity.increment ?? 0);
        return { count: 1 };
      },
      async findUnique({ where }: { where: { itemId: string } }) {
        const quantity = state.inventory[where.itemId];
        return quantity === undefined ? null : { quantity };
      },
      async findUniqueOrThrow({ where }: { where: { itemId: string } }) {
        const quantity = state.inventory[where.itemId];
        if (quantity === undefined) throw new Error('Inventory not found');
        return { itemId: where.itemId, quantity, lowStockThreshold: 2 };
      },
    },
    stockAlert: {
      async updateMany() { return { count: 0 }; },
    },
    stockMovement: {
      async create({ data }: { data: { itemId: string; quantityDelta: number; reason: string } }) {
        state.stockMovements.push(data);
      },
    },
    student: {
      async update({ data }: { data: typeof state.student }) {
        state.student = data;
      },
    },
    saleItem: {
      async deleteMany() { state.saleItems = []; },
      async createMany({ data }: { data: Array<Record<string, unknown>> }) {
        state.saleItems = data;
      },
    },
    sale: {
      async update({ data }: { data: typeof state.sale }) {
        state.sale = data;
      },
      async findUnique() { return state.sale; },
    },
    auditLog: {
      async create(args: unknown) {
        if (failAudit) throw new Error('audit failure');
        state.auditLogs.push(args);
      },
    },
  };
}

async function runMockTransaction<T>(
  state: Parameters<typeof makePersistenceTx>[0],
  work: (tx: ReturnType<typeof makePersistenceTx>) => Promise<T>,
  failAudit = false,
  failAlertInsert = false,
) {
  const draft = structuredClone(state);
  const result = await work(makePersistenceTx(draft, failAudit, failAlertInsert));
  Object.assign(state, draft);
  return result;
}
