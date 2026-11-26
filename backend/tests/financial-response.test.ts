import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import {
  mayExposeReportFinancials,
  stripFinancialAuditDetails,
  stripSaleInternalPricingDeep,
} from '../src/lib/financial-response.js';
import { serializeOverviewItems } from '../src/modules/reports/overview-data.js';

test('report finance access requires both the existing administrative role and effective grant', () => {
  assert.equal(mayExposeReportFinancials('superadmin', true), true);
  assert.equal(mayExposeReportFinancials('admin', true), true);
  assert.equal(mayExposeReportFinancials('admin', false), false);
  assert.equal(mayExposeReportFinancials('user', true), false);
  assert.equal(mayExposeReportFinancials('viewer', true), false);
});

test('sale serializer removes nested internal cost and current catalogue pricing only', () => {
  const sale = {
    id: 'sale', grandTotal: '12.00',
    items: [{ quantity: 2, unitPrice: '6.00', unitCost: '3.00', unitMarketPrice: '8.00',
      item: { id: 'item', sellingPrice: '6.00', costPrice: '3.00', marketPrice: '8.00' } }],
  };
  const result = stripSaleInternalPricingDeep(sale);
  assert.equal(result.grandTotal, '12.00');
  assert.equal(result.items[0]?.unitPrice, '6.00');
  assert.equal('unitCost' in (result.items[0] ?? {}), false);
  assert.equal(result.items[0]?.unitMarketPrice, '8.00');
  assert.deepEqual(result.items[0]?.item, { id: 'item', sellingPrice: '6.00' });
});

test('sale serializer preserves Decimal and Date JSON values while filtering restricted keys recursively', () => {
  const decimal = (value: string) => new Prisma.Decimal(value);
  const createdAt = new Date('2026-11-26T10:15:30.000Z');
  const nestedAt = new Date('2026-11-25T08:09:10.000Z');
  class UntrustedSerializable {
    unitCost = decimal('99.99');
    visibleAmount = decimal('7.50');

    toJSON() {
      return { unitCost: 'must be filtered', visibleAmount: 'custom output' };
    }
  }

  const input = {
    grandTotal: decimal('1334.50'),
    subtotal: decimal('1300.00'),
    packingCharge: decimal('34.50'),
    zero: decimal('0.00'),
    precise: decimal('9007199254740993.01'),
    createdAt,
    completedAt: null as Date | null,
    items: [
      {
        quantity: 2,
        unitPrice: decimal('600.00'),
        lineTotal: decimal('1200.00'),
        unitCost: decimal('300.00'),
        item: {
          sellingPrice: decimal('600.00'),
          costPrice: decimal('300.00'),
          marketPrice: decimal('800.00'),
        },
      },
      {
        quantity: 1,
        unitPrice: decimal('100.25'),
        lineTotal: decimal('100.25'),
        marketPrice: decimal('125.00'),
        createdAt: nestedAt,
      },
    ],
    history: [[{ completedAt: nestedAt, packingCharge: decimal('0.50'), costPrice: decimal('2.00') }]],
    custom: new UntrustedSerializable(),
  };
  const inputBefore = {
    grandTotal: input.grandTotal.toJSON(),
    createdAt: input.createdAt.toISOString(),
    firstUnitCost: input.items[0]!.unitCost.toJSON(),
    customUnitCost: input.custom.unitCost.toJSON(),
  };
  const originalSnapshot = JSON.stringify(input);

  const result = stripSaleInternalPricingDeep(input);
  const serialized = JSON.parse(JSON.stringify(result));

  assert.deepEqual(serialized, {
    grandTotal: input.grandTotal.toJSON(),
    subtotal: input.subtotal.toJSON(),
    packingCharge: input.packingCharge.toJSON(),
    zero: input.zero.toJSON(),
    precise: input.precise.toJSON(),
    createdAt: input.createdAt.toISOString(),
    completedAt: null,
    items: [
      {
        quantity: 2,
        unitPrice: input.items[0]!.unitPrice.toJSON(),
        lineTotal: input.items[0]!.lineTotal.toJSON(),
        item: { sellingPrice: input.items[0]!.item.sellingPrice.toJSON() },
      },
      {
        quantity: 1,
        unitPrice: input.items[1]!.unitPrice.toJSON(),
        lineTotal: input.items[1]!.lineTotal.toJSON(),
        createdAt: nestedAt.toISOString(),
      },
    ],
    history: [[{ completedAt: nestedAt.toISOString(), packingCharge: input.history[0]![0]!.packingCharge.toJSON() }]],
    custom: { visibleAmount: input.custom.visibleAmount.toJSON() },
  });
  assert.deepEqual(inputBefore, {
    grandTotal: input.grandTotal.toJSON(),
    createdAt: input.createdAt.toISOString(),
    firstUnitCost: input.items[0]!.unitCost.toJSON(),
    customUnitCost: input.custom.unitCost.toJSON(),
  });
  assert.equal(Prisma.Decimal.isDecimal(result.grandTotal), true);
  assert.equal(result.createdAt, createdAt);
  assert.equal(result.completedAt, null);
  assert.equal(Number(serialized.grandTotal), 1334.5);
  assert.equal(Number(serialized.zero), 0);
  assert.equal(serialized.precise, '9007199254740993.01');
  assert.equal(Date.parse(serialized.createdAt), createdAt.getTime());
  assert.equal(Number(serialized.items[0].unitPrice), 600);
  assert.equal(Number(serialized.items[1].lineTotal), 100.25);
  assert.equal(Number(serialized.precise), 9007199254740993.01);
  assert.equal(JSON.stringify(input), originalSnapshot);
});

test('audit serializer removes financial keys recursively while preserving operational details', () => {
  const result = stripFinancialAuditDetails({
    action: 'sale.edit', quantity: 3, details: { grandTotal: 10, lines: [{ unitCost: 2, itemId: 'i' }] },
  });
  assert.deepEqual(result, { action: 'sale.edit', quantity: 3, details: { lines: [{ itemId: 'i' }] } });
  assert.deepEqual(stripFinancialAuditDetails({ amount: 4, note: null, lines: [null, { marketPriceSnapshot: '8', quantity: 1 }] }), {
    note: null, lines: [null, { quantity: 1 }],
  });
});

test('overview item serializer omits revenue for nonfinancial responses and preserves authorized values', () => {
  const fixture = [{ itemId: 'i', sku: '01', nameEn: 'Pen', nameSi: 'පෑන', quantity: 4, revenue: 20, cost: 8 }];
  const operational = serializeOverviewItems(fixture, false)[0]!;
  assert.equal('revenue' in operational, false);
  assert.equal('cost' in operational, false);
  assert.equal('profit' in operational, false);
  assert.equal(operational.quantity, 4);
  const financial = serializeOverviewItems(fixture, true)[0]!;
  assert.equal(financial.revenue, 20);
  assert.equal(financial.cost, 8);
  assert.equal(financial.profit, 12);
});
