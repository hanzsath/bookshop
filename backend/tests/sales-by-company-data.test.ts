import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const backend = resolve(import.meta.dirname, '..');
let companyFixture: any[] = [];
let lastQuery: any;
const dbModule = pathToFileURL(resolve(backend, 'src/config/database.ts')).href;
mock.module(dbModule, { exports: { prisma: {
  company: { findMany: async (args: any) => { lastQuery = args; return companyFixture; } },
} } });
const { getSalesByCompanyData, summarizeCompanySales } = await import('../src/modules/reports/sales-by-company-data.ts');

function legacySummary(sales: Array<{ grandTotal: unknown; packingCharge: unknown; subtotal: unknown }>) {
  const revenue = sales.reduce((sum, sale) => sum + Number(sale.grandTotal), 0);
  const packing = sales.reduce((sum, sale) => sum + Number(sale.packingCharge), 0);
  const items = sales.reduce((sum, sale) => sum + Number(sale.subtotal), 0);
  return {
    salesCount: sales.length,
    itemsRevenue: Math.round(items * 100) / 100,
    packingRevenue: Math.round(packing * 100) / 100,
    totalRevenue: Math.round(revenue * 100) / 100,
    avgSaleValue: sales.length ? Math.round((revenue / sales.length) * 100) / 100 : 0,
  };
}

function sample(operation: () => unknown, warmups = 3, iterations = 20) {
  for (let i = 0; i < warmups; i += 1) operation();
  const times: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const start = performance.now();
    operation();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    warmups,
    iterations,
    medianMs: times[Math.floor(times.length / 2)],
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    minMs: times[0],
    maxMs: times[times.length - 1],
  };
}

test('sales-by-company output remains equivalent and omits the unused sale identifier', async () => {
  companyFixture = [
    {
      id: 'company-a', name: 'Alpha', code: 'A',
      sales: [
        { grandTotal: '10.01', packingCharge: '1.00', subtotal: '9.01' },
        { grandTotal: '4.25', packingCharge: '0.00', subtotal: '4.25' },
      ],
    },
    { id: 'company-b', name: 'Beta', code: 'B', sales: [] },
  ];
  const actual = await getSalesByCompanyData(new Date('2026-01-01Z'), new Date('2026-01-31Z'), ['company-a', 'company-b']);
  const first = legacySummary(companyFixture[0].sales);
  const second = legacySummary(companyFixture[1].sales);
  assert.deepEqual(actual, {
    rows: [
      { companyId: 'company-a', companyName: 'Alpha', companyCode: 'A', ...first },
      { companyId: 'company-b', companyName: 'Beta', companyCode: 'B', ...second },
    ],
    totals: { salesCount: 2, itemsRevenue: 13.26, packingRevenue: 1, totalRevenue: 14.26 },
  });
  assert.deepEqual(lastQuery.orderBy, { name: 'asc' });
  assert.deepEqual(lastQuery.include.sales.select, {
    grandTotal: true,
    packingCharge: true,
    subtotal: true,
  });
  assert.equal('id' in lastQuery.include.sales.select, false);
});

test('one-pass company aggregation matches the previous reductions on synthetic workloads', () => {
  const results: Record<string, unknown> = {};
  for (const rowCount of [1_000, 10_000, 50_000, 100_000]) {
    const companies = Array.from({ length: 10 }, () => [] as Array<{ subtotal: string; packingCharge: string; grandTotal: string }>);
    for (let index = 0; index < rowCount; index += 1) {
      const subtotal = ((index % 1000) + 0.17).toFixed(2);
      const packingCharge = (index % 7 === 0 ? 0.25 : 0).toFixed(2);
      const grandTotal = (Number(subtotal) + Number(packingCharge)).toFixed(2);
      companies[index % companies.length].push({ subtotal, packingCharge, grandTotal });
    }
    const previous = companies.map(legacySummary);
    const optimized = companies.map(summarizeCompanySales);
    assert.deepEqual(optimized, previous);
    results[String(rowCount)] = {
      companies: companies.length,
      previousThreePasses: sample(() => companies.map(legacySummary)),
      optimizedOnePass: sample(() => companies.map(summarizeCompanySales)),
      responseBytes: Buffer.byteLength(JSON.stringify(optimized)),
    };
  }
  console.log(`PHASE04E_COMPANY_AGGREGATION=${JSON.stringify(results)}`);
});
