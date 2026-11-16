import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getOtherInvoiceRevision,
  getOtherInvoiceStockAdjustments,
} from '../src/modules/other-invoices/edit-rules.js';

const itemA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const itemB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function invoice(overrides: Record<string, unknown> = {}) {
  return {
    invoiceNumber: 'INV-TEST-0001',
    customerName: 'Outlet',
    outletAddress: null,
    customerPhone: null,
    invoiceDate: new Date('2026-11-16T00:00:00.000Z'),
    subtotal: '25.00',
    discountPercent: '0.00',
    discountAmount: '0.00',
    packingCharge: '0.00',
    grandTotal: '25.00',
    status: 'completed',
    items: [{
      itemId: itemA,
      quantity: 2,
      skuSnapshot: 'SKU-A',
      nameEnSnapshot: 'Item A',
      nameSiSnapshot: 'Item A',
      unitCostSnapshot: '10.00',
      unitSellingPrice: '12.50',
    }],
    ...overrides,
  };
}

test('invoice stock planner reconciles increases, decreases, replacements, and removals', () => {
  assert.deepEqual(
    getOtherInvoiceStockAdjustments(
      [{ itemId: itemA, quantity: 2 }],
      [{ itemId: itemA, quantity: 5 }],
    ),
    [{ itemId: itemA, quantityDelta: -3 }],
  );
  assert.deepEqual(
    getOtherInvoiceStockAdjustments(
      [{ itemId: itemA, quantity: 5 }],
      [{ itemId: itemA, quantity: 2 }],
    ),
    [{ itemId: itemA, quantityDelta: 3 }],
  );
  assert.deepEqual(
    getOtherInvoiceStockAdjustments(
      [{ itemId: itemA, quantity: 2 }],
      [{ itemId: itemB, quantity: 4 }],
    ),
    [
      { itemId: itemA, quantityDelta: 2 },
      { itemId: itemB, quantityDelta: -4 },
    ],
  );
  assert.deepEqual(
    getOtherInvoiceStockAdjustments([{ itemId: itemA, quantity: 2 }], []),
    [{ itemId: itemA, quantityDelta: 2 }],
  );
});

test('invoice revision is stable across item ordering and changes when saved details change', () => {
  const first = invoice({
    items: [
      invoice().items[0],
      {
        itemId: itemB,
        quantity: 1,
        skuSnapshot: 'SKU-B',
        nameEnSnapshot: 'Item B',
        nameSiSnapshot: 'Item B',
        unitCostSnapshot: '5.00',
        unitSellingPrice: '6.00',
      },
    ],
  });
  const reversed = { ...first, items: [...first.items].reverse() };
  assert.equal(getOtherInvoiceRevision(first), getOtherInvoiceRevision(reversed));
  assert.notEqual(
    getOtherInvoiceRevision(first),
    getOtherInvoiceRevision({ ...first, customerName: 'Changed outlet' }),
  );
});
