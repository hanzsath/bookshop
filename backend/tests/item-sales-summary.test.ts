import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { ItemSalesSummaryQuerySchema, assertMatrixWithinLimits, resolveItemSalesSummaryPeriod, itemSalesSummaryRoleAllowed } from '../src/modules/reports/item-sales-summary-rules.js';
import { buildItemSalesSummaryMatrix } from '../src/modules/reports/item-sales-summary-matrix.js';
import { buildCompletedSaleItemAggregationQuery } from '../src/modules/reports/item-sales-summary-query.js';
import { inactiveCompanyHistoryAllowed, requireItemSalesSummaryRole, resolveItemSummaryCompanySelection } from '../src/modules/reports/item-sales-summary-access.js';
import { renderItemSalesSummaryExcel } from '../src/modules/reports/item-sales-summary-excel.js';
import { itemSummaryFilename, renderItemSalesSummaryPdf } from '../src/modules/reports/item-sales-summary-pdf.js';

const companyA = { id: 'company-a', name: 'Alpha', code: 'A' };
const companyB = { id: 'company-b', name: 'Alpha', code: 'B' };
const pen = { id: 'item-pen', sku: '001', nameEn: 'Pen', nameSi: 'පෑන' };
const book = { id: 'item-book', sku: 'B-1', nameEn: 'Book', nameSi: 'පොත' };

function pdfPageTexts(pdf: Buffer): string[] {
  const objects = new Map<number, Buffer>();
  const objectPattern = /(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj/g;
  for (const match of pdf.toString('latin1').matchAll(objectPattern)) {
    objects.set(Number(match[1]), Buffer.from(match[2], 'latin1'));
  }
  const pageObjects = [...objects.values()].filter((body) => /\/Type\s*\/Page(?:\s|\/)/.test(body.subarray(0, 300).toString('latin1')));
  const font = [...objects.values()].find((body) => /\/ToUnicode\s+\d+\s+0\s+R/.test(body.subarray(0, 500).toString('latin1')));
  assert.ok(font, 'PDF should contain a Unicode font map');
  const cmapId = Number(font.toString('latin1').match(/\/ToUnicode\s+(\d+)\s+0\s+R/)?.[1]);
  const cmapObject = objects.get(cmapId);
  assert.ok(cmapObject, 'PDF Unicode font map object should exist');
  const streamBytes = (body: Buffer): Buffer => {
    const marker = body.indexOf(Buffer.from('stream\n'));
    assert.notEqual(marker, -1, 'PDF object should contain a stream');
    const start = marker + Buffer.byteLength('stream\n');
    let end = body.lastIndexOf(Buffer.from('\nendstream'));
    if (end < start) end = body.lastIndexOf(Buffer.from('\r\nendstream'));
    assert.ok(end > start, 'PDF stream should end correctly');
    const bytes = body.subarray(start, end);
    return body.subarray(0, marker).includes(Buffer.from('/FlateDecode')) ? inflateSync(bytes) : bytes;
  };
  const cmapText = streamBytes(cmapObject!).toString('latin1');
  const range = cmapText.match(/<([\da-f]{4})>\s*<([\da-f]{4})>\s*\[([\s\S]*?)\]/i);
  assert.ok(range, 'PDF should contain a CID to Unicode range');
  const firstCid = Number.parseInt(range![1], 16);
  const unicodeValues = [...range![3].matchAll(/<([\da-f]{4})>/gi)].map((entry) => Number.parseInt(entry[1], 16));
  const cidMap = new Map(unicodeValues.map((code, index) => [firstCid + index, String.fromCharCode(code)]));
  return pageObjects.map((page) => {
    const contentId = Number(page.toString('latin1').match(/\/Contents\s+(\d+)\s+0\s+R/)?.[1]);
    const content = objects.get(contentId);
    assert.ok(content, 'each page should reference a content stream');
    const decoded = streamBytes(content!);
    return [...decoded.toString('latin1').matchAll(/\[([\s\S]*?)\]\s*TJ/g)]
      .map((run) => [...run[1].matchAll(/<([\da-f]+)>/gi)]
        .map((entry) => entry[1].match(/.{4}/g)?.map((cid) => cidMap.get(Number.parseInt(cid, 16)) ?? '').join('') ?? '')
        .join(''))
      .join('\n');
  });
}

test('summary matrix uses item rows and company columns, keeps duplicate names separate, fills zeros and balances totals', () => {
  const matrix = buildItemSalesSummaryMatrix({
    companies: [companyA, companyB], items: [pen, book],
    aggregates: [
      { companyId: companyA.id, itemId: pen.id, quantity: 10n },
      { companyId: companyA.id, itemId: book.id, quantity: 5 },
      { companyId: companyB.id, itemId: pen.id, quantity: 8 },
    ], generatedAt: '2026-11-22T00:00:00.000Z',
  });
  assert.deepEqual(matrix.items.map((item) => [item.id, item.total]), [['item-pen', 18], ['item-book', 5]]);
  assert.deepEqual(matrix.items[0].quantities, { 'company-a': 10, 'company-b': 8 });
  assert.deepEqual(matrix.items[1].quantities, { 'company-a': 5, 'company-b': 0 });
  assert.equal('nameSi' in matrix.items[0], false);
  assert.deepEqual(matrix.companies.map((company) => [company.id, company.quantity]), [['company-a', 15], ['company-b', 8]]);
  assert.equal(matrix.totals.grandTotal, 23);
  assert.equal(matrix.companies.reduce((sum, company) => sum + company.quantity, 0), matrix.totals.grandTotal);
  assert.equal(matrix.items.reduce((sum, item) => sum + item.total, 0), matrix.totals.grandTotal);
});

test('matrix leaves no-sale companies and items as zero and enforces complete-matrix size limits', () => {
  const result = buildItemSalesSummaryMatrix({ companies: [companyA], items: [pen], aggregates: [], generatedAt: 'x' });
  assert.equal(result.items[0].quantities[companyA.id], 0);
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

test('aggregation SQL includes completed current sale item rows, English item search and stable grouping', () => {
  const query = buildCompletedSaleItemAggregationQuery({ startInclusive: new Date('2026-01-01T00:00:00Z'), endExclusive: null, itemSearch: "x%' OR true --" });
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
  const scoped = buildCompletedSaleItemAggregationQuery({ startInclusive: null, endExclusive: null, itemSearch: '', companyIds: ['00000000-0000-4000-8000-000000000001'] });
  assert.match(scoped.sql, /s\.company_id IN/);
  assert.ok(scoped.values.includes('00000000-0000-4000-8000-000000000001'));
  const empty = buildCompletedSaleItemAggregationQuery({ startInclusive: null, endExclusive: null, itemSearch: '', companyIds: [] });
  assert.match(empty.sql, /AND FALSE/);
});

test('edited sale aggregation reads saved current quantity and void sales are excluded by the query predicate', () => {
  const query = buildCompletedSaleItemAggregationQuery({ startInclusive: null, endExclusive: null, itemSearch: '' });
  assert.match(query.sql, /s\.status = 'completed'/);
  const report = buildItemSalesSummaryMatrix({ companies: [companyA], items: [pen], aggregates: [{ companyId: companyA.id, itemId: pen.id, quantity: 8 }], generatedAt: 'x' });
  assert.equal(report.items[0].quantities[companyA.id], 8);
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

test('company selection cannot widen the existing authorized scope and preserves explicit empty selection', () => {
  assert.deepEqual(resolveItemSummaryCompanySelection(undefined, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(resolveItemSummaryCompanySelection(['b'], ['a', 'b']), ['b']);
  assert.deepEqual(resolveItemSummaryCompanySelection([], ['a', 'b']), []);
  assert.equal(resolveItemSummaryCompanySelection(['a'], undefined)?.[0], 'a');
  assert.throws(() => resolveItemSummaryCompanySelection(['outside'], ['a', 'b']), { status: 403 });
});

test('Excel workbook stores item rows, numeric quantities, text SKUs, totals, and freezes first two columns', async () => {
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
  assert.equal(sheet.getCell('A6').value, '001');
  assert.equal(sheet.getCell('B6').value, '=CMD()');
  assert.equal(typeof sheet.getCell('C6').value, 'number');
  assert.equal(sheet.getCell('C6').value, 12);
  assert.equal(sheet.views[0].xSplit, 2);
  assert.equal(sheet.getCell('D6').value, 12);
  assert.equal(sheet.getCell('B5').value, 'Item Name');
  assert.equal(sheet.getCell('C5').value, '=2+3');
  assert.equal(sheet.getCell('B7').value, 'TOTAL');
  assert.equal(sheet.getCell('D7').value, 12);
  assert.equal(sheet.getCell('A5').fill.fgColor?.argb, 'FF26466D');
  assert.equal(sheet.getCell('D6').fill.fgColor?.argb, 'FFEDF4EF');
  assert.match(sheet.getCell('C6').numFmt, /—/);
  assert.equal(sheet.getCell('B7').fill.fgColor?.argb, 'FFDCE6F2');
});

test('matrix sorts numeric SKUs naturally and preserves original SKU strings', () => {
  const sorted = buildItemSalesSummaryMatrix({ companies: [companyA], items: [
    { id: 'sku10', sku: '10', nameEn: 'Ten', nameSi: null }, { id: 'sku02', sku: '02', nameEn: 'Two', nameSi: null },
    { id: 'sku1', sku: '1', nameEn: 'One', nameSi: null }, { id: 'skua10', sku: 'A10', nameEn: 'A ten', nameSi: null },
    { id: 'skua2', sku: 'A2', nameEn: 'A two', nameSi: null },
  ], aggregates: [], generatedAt: 'x' });
  assert.deepEqual(sorted.items.map((item) => item.sku), ['1', '02', '10', 'A2', 'A10']);
});

test('query validation supports explicit empty selections and bounded UUID company selection', () => {
  assert.deepEqual(ItemSalesSummaryQuerySchema.parse({ companyIds: '' }).companyIds, []);
  assert.deepEqual(ItemSalesSummaryQuerySchema.parse({ companyIds: '00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002' }).companyIds, ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002']);
  assert.equal(ItemSalesSummaryQuerySchema.safeParse({ companyIds: 'not-a-uuid' }).success, false);
});

test('PDF export emits valid multi-page PDF with Unicode labels, logo fallback, and date-safe filename', async () => {
  const companies = Array.from({ length: 50 }, (_, index) => ({ id: `company-${index}`, name: `ආයතනය ${index}`, code: `C${index}` }));
  const items = Array.from({ length: 11 }, (_, index) => ({ id: `item-${index}`, sku: `00${index}`, nameEn: `Item ${index}`, nameSi: `අයිතමය ${index}` }));
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...buildItemSalesSummaryMatrix({ companies, items, aggregates: [], generatedAt: '2026-11-22T00:00:00.000Z' }) };
  const pdf = await renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null);
  assert.equal(pdf.subarray(0, 8).toString('ascii'), '%PDF-1.3');
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length > 1);
  assert.match(pdf.toString('latin1'), /\/MediaBox \[0 0 841\.89 595\.28\]/);
  assert.match(itemSummaryFilename('xlsx', new Date('2026-11-21T20:00:00.000Z')), /Item_Sales_Summary_2026-11-22\.xlsx$/);
});

test('47-item five-company PDF has exactly three content pages and one matching footer on each page', async () => {
  const companies = Array.from({ length: 5 }, (_, index) => ({ id: `company-${index + 1}`, name: `Company ${index + 1}`, code: `C${index + 1}` }));
  const items = Array.from({ length: 47 }, (_, index) => ({ id: `item-${index + 1}`, sku: String(index + 1).padStart(2, '0'), nameEn: `Fixture item ${index + 1}`, nameSi: null }));
  const aggregates = items.flatMap((item) => companies.map((company) => ({ companyId: company.id, itemId: item.id, quantity: 1 })));
  const matrix = buildItemSalesSummaryMatrix({ companies, items, aggregates, generatedAt: '2026-11-24T00:00:00.000Z' });
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...matrix };
  const pages = pdfPageTexts(await renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null));

  assert.equal(pages.length, 3);
  pages.forEach((text, index) => {
    assert.equal(text.match(/Bookshop Management System · Page \d+ of 3/g)?.length, 1);
    assert.ok(text.includes(`Bookshop Management System · Page ${index + 1} of 3`));
    assert.ok(text.includes('ITEM SALES SUMMARY'));
    assert.ok(text.includes('Company 1') && text.includes('Company 5'));
    assert.match(text, /Fixture item \d+/); // No footer-only page.
  });
  const combined = pages.join('\n');
  for (let index = 1; index <= 47; index += 1) assert.equal(combined.match(new RegExp(`Fixture item ${index}(?!\\d)`, 'g'))?.length, 1, `item ${index} must appear exactly once`);
  assert.ok(pages[2].includes('TOTAL'));
  assert.ok(pages[2].includes('235'));
});

test('PDF separates horizontal company groups into pages without losing items, companies, or totals', async () => {
  const companies = Array.from({ length: 12 }, (_, index) => ({ id: `group-company-${index + 1}`, name: `Group Company ${index + 1}`, code: `G${index + 1}` }));
  const items = Array.from({ length: 3 }, (_, index) => ({ id: `group-item-${index + 1}`, sku: String(index + 1).padStart(2, '0'), nameEn: `Group Item ${index + 1}`, nameSi: null }));
  const aggregates = items.flatMap((item) => companies.map((company) => ({ companyId: company.id, itemId: item.id, quantity: 1 })));
  const matrix = buildItemSalesSummaryMatrix({ companies, items, aggregates, generatedAt: '2026-11-24T00:00:00.000Z' });
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...matrix };
  const pages = pdfPageTexts(await renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null));
  assert.equal(pages.length, 3);
  pages.forEach((page, index) => {
    assert.ok(page.includes(`Bookshop Management System · Page ${index + 1} of 3`));
    assert.equal(page.match(/Bookshop Management System · Page \d+ of 3/g)?.length, 1);
    assert.match(page, /Group Item 1/);
    assert.match(page, /Group Item 2/);
    assert.match(page, /Group Item 3/);
  });
  const allText = pages.join('\n');
  for (let index = 1; index <= 12; index += 1) assert.ok(allText.includes(`Group Company ${index}`));
  assert.ok(pages[2].includes('TOTAL'));
  assert.ok(pages[2].includes('36'));
});

test('single-page PDF has one footer and long English item names remain in page content', async () => {
  const longName = `Long English item ${'description '.repeat(16)}`.trim();
  const matrix = buildItemSalesSummaryMatrix({
    companies: [companyA], items: [{ id: 'long-item', sku: '0007', nameEn: longName, nameSi: null }],
    aggregates: [{ companyId: companyA.id, itemId: 'long-item', quantity: 4 }], generatedAt: '2026-11-24T00:00:00.000Z',
  });
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...matrix };
  const pages = pdfPageTexts(await renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null));
  assert.equal(pages.length, 1);
  assert.equal(pages[0].match(/Bookshop Management System · Page \d+ of 1/g)?.length, 1);
  for (const word of longName.split(/\s+/)) assert.ok(pages[0].includes(word));
  assert.ok(pages[0].includes('TOTAL'));
});

test('PDF refuses an excessive page count rather than silently truncating the matrix', async () => {
  const companies = Array.from({ length: 5_000 }, (_, index) => ({ id: `c-${index}`, name: `Company ${index}`, code: `C${index}` }));
  const matrix = buildItemSalesSummaryMatrix({ companies, items: [pen], aggregates: [], generatedAt: 'x' });
  const data = { title: 'Item Sales Summary', period: { preset: 'all_time' as const, label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' as const }, ...matrix };
  await assert.rejects(renderItemSalesSummaryPdf(data, { name: 'Bookshop' }, null), (error: unknown) => Boolean(error && typeof error === 'object' && 'status' in error && error.status === 413));
});
