import assert from 'node:assert/strict';
import test from 'node:test';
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
