import test from 'node:test';
import assert from 'node:assert/strict';
import { ItemSalesSummaryQuerySchema, assertMatrixWithinLimits, resolveItemSalesSummaryPeriod, itemSalesSummaryRoleAllowed } from '../src/modules/reports/item-sales-summary-rules.js';
import { buildItemSalesSummaryMatrix } from '../src/modules/reports/item-sales-summary-matrix.js';
import { buildCompletedSaleItemAggregationQuery } from '../src/modules/reports/item-sales-summary-query.js';
import { inactiveCompanyHistoryAllowed, requireItemSalesSummaryRole } from '../src/modules/reports/item-sales-summary-access.js';
import { renderItemSalesSummaryExcel } from '../src/modules/reports/item-sales-summary-excel.js';
import { itemSummaryFilename, renderItemSalesSummaryPdf } from '../src/modules/reports/item-sales-summary-pdf.js';

const companyA = { id: 'company-a', name: 'Alpha', code: 'A' };
const companyB = { id: 'company-b', name: 'Alpha', code: 'B' };
const pen = { id: 'item-pen', sku: '001', nameEn: 'Pen', nameSi: 'පෑන' };
const book = { id: 'item-book', sku: 'B-1', nameEn: 'Book', nameSi: 'පොත' };

test('summary matrix groups by stable IDs, keeps duplicate names separate, fills zeros and balances totals', () => {
  const matrix = buildItemSalesSummaryMatrix({
    companies: [companyA, companyB], items: [pen, book],
    aggregates: [
      { companyId: companyA.id, itemId: pen.id, quantity: 10n },
      { companyId: companyA.id, itemId: book.id, quantity: 5 },
      { companyId: companyB.id, itemId: pen.id, quantity: 8 },
    ], generatedAt: '2026-11-22T00:00:00.000Z',
  });
  assert.deepEqual(matrix.rows.map((row) => [row.companyId, row.total]), [['company-a', 15], ['company-b', 8]]);
  assert.deepEqual(matrix.rows[1].quantities, { 'item-pen': 8, 'item-book': 0 });
  assert.deepEqual(matrix.items.map((item) => item.quantity), [18, 5]);
  assert.equal(matrix.totals.grandTotal, 23);
  assert.equal(matrix.rows.reduce((sum, row) => sum + row.total, 0), matrix.totals.grandTotal);
  assert.equal(matrix.items.reduce((sum, item) => sum + item.quantity, 0), matrix.totals.grandTotal);
});

test('matrix leaves no-sale companies and items as zero and enforces complete-matrix size limits', () => {
  const result = buildItemSalesSummaryMatrix({ companies: [companyA], items: [pen], aggregates: [], generatedAt: 'x' });
  assert.equal(result.rows[0].quantities[pen.id], 0);
  assert.equal(result.totals.grandTotal, 0);
  assert.throws(() => assertMatrixWithinLimits(1_000, 101), { status: 413 });
});

test('date presets use Asia/Colombo day boundaries and custom end dates are exclusive after the day', () => {
  const now = new Date('2026-11-30T21:00:00.000Z'); // Dec 1 in Colombo
  const today = resolveItemSalesSummaryPeriod(ItemSalesSummaryQuerySchema.parse({ preset: 'today' }), now);
  assert.equal(today.from, '2026-12-01');
  assert.equal(today.startInclusive?.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(today.endExclusive?.toISOString(), '2026-12-01T18:30:00.000Z');

  const month = resolveItemSalesSummaryPeriod(ItemSalesSummaryQuerySchema.parse({ preset: 'this_month' }), now);
  assert.equal(month.from, '2026-12-01');
  assert.equal(month.to, '2026-12-31');
  assert.equal(month.endExclusive?.toISOString(), '2026-12-31T18:30:00.000Z');

  const custom = resolveItemSalesSummaryPeriod(ItemSalesSummaryQuerySchema.parse({ preset: 'custom', from: '2026-01-31', to: '2026-02-01' }), now);
  assert.equal(custom.endExclusive?.toISOString(), '2026-02-01T18:30:00.000Z');
});

test('date query requires valid ordered custom dates and rejects unknown fields', () => {
  assert.equal(ItemSalesSummaryQuerySchema.safeParse({ preset: 'custom', from: '2026-02-01', to: '2026-01-31' }).success, false);
  assert.equal(ItemSalesSummaryQuerySchema.safeParse({ preset: 'custom', from: '2026-02-30', to: '2026-03-01' }).success, false);
  assert.equal(ItemSalesSummaryQuerySchema.safeParse({ preset: 'today', companyId: 'forbidden' }).success, false);
  assert.equal(ItemSalesSummaryQuerySchema.parse({}).preset, 'all_time');
});

test('aggregation SQL includes only completed timestamped sales, current sale item rows and stable grouping', () => {
  const query = buildCompletedSaleItemAggregationQuery({ startInclusive: new Date('2026-01-01T00:00:00Z'), endExclusive: null, companySearch: "x%' OR true --", itemSearch: 'Pen' });
  assert.match(query.sql, /s\.status = 'completed'/);
  assert.match(query.sql, /s\.completed_at IS NOT NULL/);
  assert.match(query.sql, /s\.completed_at >=/);
  assert.match(query.sql, /s\.completed_at </);
  assert.match(query.sql, /SUM\(si\.quantity\)/);
  assert.match(query.sql, /GROUP BY s\.company_id, si\.item_id/);
  assert.match(query.sql, /INNER JOIN sale_items si ON si\.sale_id = s\.id/);
  assert.equal(query.sql.includes("x%' OR true --"), false);
  assert.ok(query.values.includes("x%' OR true --"));
});

test('admin company scope is parameterized in the aggregation query and an empty scope denies all rows', () => {
  const scoped = buildCompletedSaleItemAggregationQuery({ startInclusive: null, endExclusive: null, companySearch: '', itemSearch: '', companyIds: ['00000000-0000-4000-8000-000000000001'] });
  assert.match(scoped.sql, /s\.company_id IN/);
  assert.ok(scoped.values.includes('00000000-0000-4000-8000-000000000001'));
  const empty = buildCompletedSaleItemAggregationQuery({ startInclusive: null, endExclusive: null, companySearch: '', itemSearch: '', companyIds: [] });
  assert.match(empty.sql, /AND FALSE/);
});

test('edited sale aggregation reads saved current quantity and void sales are excluded by the query predicate', () => {
  const query = buildCompletedSaleItemAggregationQuery({ startInclusive: null, endExclusive: null, companySearch: '', itemSearch: '' });
  assert.match(query.sql, /s\.status = 'completed'/);
  const report = buildItemSalesSummaryMatrix({ companies: [companyA], items: [pen], aggregates: [{ companyId: companyA.id, itemId: pen.id, quantity: 8 }], generatedAt: 'x' });
  assert.equal(report.rows[0].quantities[pen.id], 8);
});

test('only authenticated superadmin and admin roles pass the dedicated report guard', () => {
  for (const role of ['superadmin', 'admin']) assert.equal(itemSalesSummaryRoleAllowed(role), true);
  for (const role of ['user', 'viewer', 'custom', undefined]) assert.equal(itemSalesSummaryRoleAllowed(role), false);

  const callGuard = (user?: { id: string; role: string }) => {
    let status = 0;
    let passed = false;
    const req = { user } as never;
    const res = { status(value: number) { status = value; return this; }, json() { return this; } } as never;
    requireItemSalesSummaryRole(req, res, (() => { passed = true; }) as never);
    return { status, passed };
  };
  assert.deepEqual(callGuard(), { status: 401, passed: false });
  assert.deepEqual(callGuard({ id: 'u', role: 'user' }), { status: 403, passed: false });
  assert.deepEqual(callGuard({ id: 'a', role: 'admin' }), { status: 0, passed: true });
});

test('deactivated company history is visible only through an existing membership and effective company grant', () => {
  assert.equal(inactiveCompanyHistoryAllowed({ hasMembership: true, companyOverride: null, permissionEvaluatorEnabled: false, permissionDefinitionAvailable: true, roleDefault: null, legacyRoleAllowed: true }), true);
  assert.equal(inactiveCompanyHistoryAllowed({ hasMembership: false, companyOverride: 'grant', permissionEvaluatorEnabled: false, permissionDefinitionAvailable: true, roleDefault: null, legacyRoleAllowed: true }), false);
  assert.equal(inactiveCompanyHistoryAllowed({ hasMembership: true, companyOverride: 'deny', permissionEvaluatorEnabled: false, permissionDefinitionAvailable: true, roleDefault: null, legacyRoleAllowed: true }), false);
  assert.equal(inactiveCompanyHistoryAllowed({ hasMembership: true, companyOverride: null, permissionEvaluatorEnabled: true, permissionDefinitionAvailable: true, roleDefault: 'allow', legacyRoleAllowed: false }), true);
  assert.equal(inactiveCompanyHistoryAllowed({ hasMembership: true, companyOverride: 'grant', permissionEvaluatorEnabled: true, permissionDefinitionAvailable: false, roleDefault: 'allow', legacyRoleAllowed: true }), false);
  assert.equal(inactiveCompanyHistoryAllowed({ hasMembership: true, companyOverride: null, permissionEvaluatorEnabled: true, permissionDefinitionAvailable: true, roleDefault: null, legacyRoleAllowed: true }), false);
});

test('Excel workbook stores literal text, numeric quantities, totals, and frozen headings', async () => {
  const matrix = buildItemSalesSummaryMatrix({
    companies: [{ id: 'c', name: '=2+3', code: 'C' }], items: [{ id: 'i', sku: '001', nameEn: '=CMD()', nameSi: 'पෑන' }],
    aggregates: [{ companyId: 'c', itemId: 'i', quantity: 12 }], generatedAt: '2026-11-22T00:00:00.000Z',
  });
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...matrix };
  const bytes = await renderItemSalesSummaryExcel(data, { name: 'Bookshop' });
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const sheet = workbook.getWorksheet('Item Sales Summary')!;
  assert.equal(sheet.getCell('A6').value, '=2+3');
  assert.equal(typeof sheet.getCell('B6').value, 'number');
  assert.equal(sheet.getCell('B6').value, 12);
  assert.equal(sheet.views[0].xSplit, 1);
  assert.equal(sheet.getCell('C7').value, 12);
  assert.equal(sheet.getCell('B5').value, 'पෑන / =CMD() · 001');
});

test('PDF export emits valid multi-page PDF with Unicode labels, logo fallback, and date-safe filename', async () => {
  const companies = Array.from({ length: 50 }, (_, index) => ({ id: `company-${index}`, name: `ආයතනය ${index}`, code: `C${index}` }));
  const items = Array.from({ length: 11 }, (_, index) => ({ id: `item-${index}`, sku: `00${index}`, nameEn: `Item ${index}`, nameSi: `අයිතමය ${index}` }));
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...buildItemSalesSummaryMatrix({ companies, items, aggregates: [], generatedAt: '2026-11-22T00:00:00.000Z' }) };
  const pdf = await renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null);
  assert.equal(pdf.subarray(0, 8).toString('ascii'), '%PDF-1.3');
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length > 1);
  assert.match(itemSummaryFilename('xlsx', new Date('2026-11-21T20:00:00.000Z')), /2026-11-22\.xlsx$/);
});

test('PDF refuses an excessive page count rather than silently truncating the matrix', async () => {
  const companies = Array.from({ length: 5_000 }, (_, index) => ({ id: `c-${index}`, name: `Company ${index}`, code: `C${index}` }));
  const matrix = buildItemSalesSummaryMatrix({ companies, items: [pen], aggregates: [], generatedAt: 'x' });
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...matrix };
  await assert.rejects(renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null), (error: unknown) => Boolean(error && typeof error === 'object' && 'status' in error && error.status === 413));
});
