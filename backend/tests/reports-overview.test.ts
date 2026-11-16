import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOverviewFinancials,
  getReportDateRange,
  monthStart,
  OverviewDrilldownSchema,
  OverviewQuerySchema,
} from '../src/modules/reports/overview-rules.js';
import {
  mergeCompanySales,
  serializeOverviewItems,
} from '../src/modules/reports/overview-data.js';

test('overview query validates real ordered dates and supported grouping', () => {
  assert.equal(OverviewQuerySchema.safeParse({
    from: '2026-02-01',
    to: '2026-02-28',
    grouping: 'week',
  }).success, true);

  assert.equal(OverviewQuerySchema.safeParse({
    from: '2026-02-30',
    to: '2026-03-01',
    grouping: 'day',
  }).success, false);

  assert.equal(OverviewQuerySchema.safeParse({
    from: '2026-03-02',
    to: '2026-03-01',
    grouping: 'year',
  }).success, false);
});

test('overview drilldown requires an item identifier and validates company UUIDs', () => {
  assert.equal(OverviewDrilldownSchema.safeParse({
    from: '2026-01-01',
    to: '2026-01-31',
    type: 'item',
  }).success, false);

  assert.equal(OverviewDrilldownSchema.safeParse({
    from: '2026-01-01',
    to: '2026-01-31',
    type: 'revenue',
    companyId: 'not-a-uuid',
  }).success, false);

  assert.equal(OverviewDrilldownSchema.safeParse({
    from: '2026-01-01',
    to: '2026-01-31',
    type: 'profit',
  }).success, true);
});

test('overview report dates use inclusive UTC calendar-day boundaries', () => {
  const { fromDate, toDate } = getReportDateRange('2026-04-03', '2026-04-07');
  assert.equal(fromDate.toISOString(), '2026-04-03T00:00:00.000Z');
  assert.equal(toDate.toISOString(), '2026-04-07T23:59:59.999Z');
  assert.equal(monthStart(fromDate).toISOString(), '2026-04-01T00:00:00.000Z');
});

test('overview operating profit uses recorded revenue and costs, and withholds company profit when overhead is unallocated', () => {
  const allCompanies = calculateOverviewFinancials({
    itemsRevenue: 1200.126,
    cogs: 700.05,
    packingRevenue: 25,
    salaryExpense: 100,
    otherExpenses: 50,
    companySelected: false,
  });
  assert.deepEqual(allCompanies, {
    itemsRevenue: 1200.13,
    cogs: 700.05,
    grossProfit: 500.08,
    packingRevenue: 25,
    salaryExpense: 100,
    otherExpenses: 50,
    operatingProfit: 375.08,
  });

  const company = calculateOverviewFinancials({
    itemsRevenue: 1200,
    cogs: 700,
    packingRevenue: 25,
    salaryExpense: 100,
    otherExpenses: 50,
    companySelected: true,
  });
  assert.equal(company.grossProfit, 500);
  assert.equal(company.operatingProfit, null);
});

test('company comparison keeps authorized companies with no sales at zero', () => {
  const rows = mergeCompanySales(
    [
      { id: 'company-a', name: 'North', code: 'N' },
      { id: 'company-b', name: 'South', code: 'S' },
    ],
    [{
      companyId: 'company-a',
      salesCount: 2,
      itemsRevenue: 120,
      packingRevenue: 10,
      totalRevenue: 130,
    }],
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], {
    companyId: 'company-b',
    companyName: 'South',
    companyCode: 'S',
    salesCount: 0,
    itemsRevenue: 0,
    packingRevenue: 0,
    totalRevenue: 0,
  });
});

test('overview item response omits cost and profit when financial access is denied', () => {
  const item = {
    itemId: 'item-a',
    sku: 'SKU-A',
    nameEn: 'Book',
    nameSi: 'පොත',
    quantity: 3,
    revenue: 50,
    cost: 30,
  };
  const publicRow = serializeOverviewItems([item], false)[0];
  assert.equal('cost' in publicRow, false);
  assert.equal('profit' in publicRow, false);
  assert.equal(serializeOverviewItems([item], true)[0].profit, 20);
});
