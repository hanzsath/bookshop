import test from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma } from '@prisma/client';
import { getSaleEditInventoryAdjustments } from '../src/modules/sales/sale-edit-rules.js';
import { persistSaleEdit } from '../src/modules/sales/sale-edit-persistence.js';
import {
  lockSaleForUpdate,
  voidSaleInTransaction,
} from '../src/modules/sales/sale-transactions.js';

const itemA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const itemB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('concurrent edit and void serialize on the sale lock; void restores edited quantities exactly once', async () => {
  const state = {
    sale: {
      id: 'sale-id',
      status: 'completed',
      subtotal: 10,
      packingCharge: 0,
      grandTotal: 10,
      notes: null as string | null,
    },
    saleItems: [{ saleId: 'sale-id', itemId: itemA, quantity: 1 }],
    inventory: { [itemA]: -1, [itemB]: 5 },
    stockMovements: [] as Array<{
      itemId: string;
      quantityDelta: number;
      reason: string;
      referenceId: string;
    }>,
    student: { studentNumber: '001', barcode: null, fullName: 'Student' },
    auditLogs: [] as unknown[],
    payments: [{ id: 'payment-1', amount: '10.00' }],
  };
  const { transaction, waitForLockRequest } = makeLockedTransaction(state);
  let releaseEdit!: () => void;
  let acquiredEdit!: () => void;
  const editHasLock = new Promise<void>((resolve) => { acquiredEdit = resolve; });
  const continueEdit = new Promise<void>((resolve) => { releaseEdit = resolve; });
  let voidFinished = false;

  const editPromise = transaction(async (tx) => {
    const sale = await lockSaleForUpdate(tx, 'sale-id');
    assert.equal(sale?.items[0].quantity, 1);
    acquiredEdit();
    await continueEdit;
    await persistSaleEdit(tx, {
      saleId: 'sale-id',
      studentId: 'student-id',
      saleNumber: 'INV-1',
      userId: 'editor-id',
      student: state.student,
      sale: { subtotal: 30, packingCharge: 0, grandTotal: 30, notes: null },
      lines: [{
        itemId: itemB,
        quantity: 3,
        unitCost: 6,
        unitMarketPrice: 12,
        unitPrice: 10,
        lineTotal: 30,
      }],
      adjustments: getSaleEditInventoryAdjustments(
        [{ itemId: itemA, quantity: 1 }],
        [{ itemId: itemB, quantity: 3 }],
      ),
      itemById: new Map([
        [itemA, { id: itemA, sku: 'A', nameEn: 'A', nameSi: 'A' }],
        [itemB, { id: itemB, sku: 'B', nameEn: 'B', nameSi: 'B' }],
      ]),
      auditDetails: { before: {}, after: {} },
    });
  });

  await editHasLock;
  const voidPromise = transaction(async (tx) => {
    await voidSaleInTransaction(tx, {
      saleId: 'sale-id',
      userId: 'voider-id',
      reason: 'duplicate',
    });
    voidFinished = true;
  });

  await waitForLockRequest(2);
  assert.equal(voidFinished, false);
  releaseEdit();
  await Promise.all([editPromise, voidPromise]);

  assert.equal(state.sale.status, 'void');
  assert.deepEqual(state.saleItems.map(({ itemId, quantity }) => ({ itemId, quantity })), [
    { itemId: itemB, quantity: 3 },
  ]);
  assert.deepEqual(state.inventory, { [itemA]: 0, [itemB]: 5 });
  assert.deepEqual(
    state.stockMovements.map(({ itemId, quantityDelta, reason }) => ({
      itemId,
      quantityDelta,
      reason,
    })),
    [
      { itemId: itemA, quantityDelta: 1, reason: 'sale_edit' },
      { itemId: itemB, quantityDelta: -3, reason: 'sale_edit' },
      { itemId: itemB, quantityDelta: 3, reason: 'void_reversal' },
    ],
  );
  assert.deepEqual(state.payments, [{ id: 'payment-1', amount: '10.00' }]);

  await assert.rejects(
    transaction((tx) => voidSaleInTransaction(tx, {
      saleId: 'sale-id',
      userId: 'voider-id',
      reason: 'duplicate again',
    })),
    /Already voided/,
  );
  assert.deepEqual(state.inventory, { [itemA]: 0, [itemB]: 5 });
  assert.equal(state.stockMovements.length, 3);
});

function makeLockedTransaction(state: {
  sale: {
    id: string;
    status: string;
    subtotal: number;
    packingCharge: number;
    grandTotal: number;
    notes: string | null;
  };
  saleItems: Array<{ saleId: string; itemId: string; quantity: number }>;
  inventory: Record<string, number>;
  stockMovements: Array<{
    itemId: string;
    quantityDelta: number;
    reason: string;
    referenceId: string;
  }>;
  student: { studentNumber: string; barcode: string | null; fullName: string };
  auditLogs: unknown[];
  payments: Array<{ id: string; amount: string }>;
}) {
  let lockTail = Promise.resolve();
  let lockRequests = 0;
  const lockRequestWaiters = new Map<number, () => void>();

  async function transaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    let unlock: (() => void) | undefined;
    const tx = {
      async $queryRaw() {
        lockRequests += 1;
        lockRequestWaiters.get(lockRequests)?.();
        let release!: () => void;
        const previous = lockTail;
        lockTail = new Promise<void>((resolve) => { release = resolve; });
        await previous;
        unlock = release;
        return [];
      },
      sale: {
        async findUnique() {
          return {
            ...state.sale,
            studentId: 'student-id',
            student: {
              ...state.student,
              companyId: 'company-id',
              company: { packingChargeEnabled: true },
            },
            company: { packingChargeEnabled: true },
            items: state.saleItems.map(({ itemId, quantity }) => ({
              itemId,
              quantity,
            })),
          };
        },
        async update({ data }: { data: Record<string, unknown> }) {
          Object.assign(state.sale, data);
        },
      },
      inventory: {
        async updateMany(args: {
          where: { itemId: string; quantity?: { gte: number } };
          data: { quantity: { decrement?: number; increment?: number } };
        }) {
          const current = state.inventory[args.where.itemId];
          if (current === undefined || (args.where.quantity && current < args.where.quantity.gte)) {
            return { count: 0 };
          }
          state.inventory[args.where.itemId] =
            current - (args.data.quantity.decrement ?? 0) +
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
        async findFirst() { return null; },
        async create() {},
        async updateMany() { return { count: 0 }; },
      },
      stockMovement: {
        async create({ data }: { data: {
          itemId: string;
          quantityDelta: number;
          reason: string;
          referenceId: string;
          createdBy: string;
        } }) {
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
        async createMany({ data }: { data: Array<{
          saleId: string;
          itemId: string;
          quantity: number;
        }> }) {
          state.saleItems = data;
        },
      },
      auditLog: {
        async create(args: unknown) { state.auditLogs.push(args); },
      },
    };

    try {
      return await work(tx as unknown as Prisma.TransactionClient);
    } finally {
      unlock?.();
    }
  }

  function waitForLockRequest(count: number) {
    if (lockRequests >= count) return Promise.resolve();
    return new Promise<void>((resolve) => {
      lockRequestWaiters.set(count, resolve);
    });
  }

  return { transaction, waitForLockRequest };
}
