import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildItemSalesSummaryQuery, filterSummaryItems, formatItemColumnLabel } from '../src/pages/item-sales-summary-model.ts';
import { isAdminOrSuperadminRole, ITEM_SALES_SUMMARY_ROLES, roleAllowed } from '../src/lib/item-sales-summary-access.ts';

test('item summary query defaults to all companies and preserves item search', () => {
  const query = new URLSearchParams(buildItemSalesSummaryQuery({
    preset: 'all_time', from: '', to: '', companyIds: null, itemSearch: ' Pen ',
  }));
  assert.equal(query.get('preset'), 'all_time');
  assert.equal(query.get('itemSearch'), 'Pen');
  assert.equal(query.has('companyIds'), false);
});

test('company selection distinguishes all companies from an explicitly empty selection', () => {
  assert.equal(new URLSearchParams(buildItemSalesSummaryQuery({ preset: 'today', from: '', to: '', companyIds: null, itemSearch: '' })).has('companyIds'), false);
  assert.equal(new URLSearchParams(buildItemSalesSummaryQuery({ preset: 'today', from: '', to: '', companyIds: [], itemSearch: '' })).get('companyIds'), '');
  assert.equal(new URLSearchParams(buildItemSalesSummaryQuery({ preset: 'today', from: '', to: '', companyIds: ['c2', 'c1'], itemSearch: '' })).get('companyIds'), 'c2,c1');
});

test('custom date range requires both dates in ascending order', () => {
  assert.equal(buildItemSalesSummaryQuery({ preset: 'custom', from: '', to: '', companyIds: null, itemSearch: '' }), null);
  assert.equal(buildItemSalesSummaryQuery({ preset: 'custom', from: '2026-02-02', to: '2026-02-01', companyIds: null, itemSearch: '' }), null);
  const query = new URLSearchParams(buildItemSalesSummaryQuery({ preset: 'custom', from: '2026-01-31', to: '2026-02-01', companyIds: null, itemSearch: '' }));
  assert.equal(query.get('from'), '2026-01-31');
  assert.equal(query.get('to'), '2026-02-01');
});

test('item labels are English-only, use a missing-name placeholder, and leave SKU separate', () => {
  assert.equal(formatItemColumnLabel({ nameSi: 'පෑන', nameEn: 'Pen', sku: '001' }), 'Pen');
  assert.equal(formatItemColumnLabel({ nameSi: 'පොත', nameEn: null, sku: 'B-1' }), 'Unnamed item');
});

test('item search matches SKU or English name and always retains natural SKU order', () => {
  const items = [
    { id: '10', sku: '10', nameEn: 'Pencil' }, { id: '2', sku: '02', nameEn: 'Pencil' },
    { id: 'a10', sku: 'A10', nameEn: 'Rule' }, { id: 'a2', sku: 'A2', nameEn: 'Rule' },
  ];
  assert.deepEqual(filterSummaryItems(items, '').map(({ id }) => id), ['2', '10', 'a2', 'a10']);
  assert.deepEqual(filterSummaryItems(items, 'pencil').map(({ id }) => id), ['2', '10']);
  assert.deepEqual(filterSummaryItems(items, 'A10').map(({ id }) => id), ['a10']);
});

test('only superadmin and admin roles can enter the module or see its restricted navigation item', () => {
  assert.deepEqual(ITEM_SALES_SUMMARY_ROLES, ['superadmin', 'admin']);
  for (const role of ITEM_SALES_SUMMARY_ROLES) {
    assert.equal(isAdminOrSuperadminRole(role), true);
    assert.equal(roleAllowed(role, ITEM_SALES_SUMMARY_ROLES), true);
  }
  for (const role of ['user', 'viewer', undefined]) {
    assert.equal(isAdminOrSuperadminRole(role), false);
    assert.equal(roleAllowed(role, ITEM_SALES_SUMMARY_ROLES), false);
  }
});

test('report page uses item rows, dynamic company columns, compact filters and sticky identifier columns', async () => {
  const page = await readFile(new URL('../src/pages/ItemSalesSummaryPage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/styles/ItemSalesSummaryPage.css', import.meta.url), 'utf8');
  assert.match(page, /<th scope="col" className="item-summary-sku">SKU<\/th>/);
  assert.match(page, /<th scope="col" className="item-summary-name">Item Name<\/th>/);
  assert.match(page, /report\.companies\.map\(\(company\)/);
  assert.match(page, /report\.items\.map\(\(item/);
  assert.match(page, /setCompanyIds\(null\)/);
  assert.match(page, /setCompanyIds\(\[\]\)/);
  assert.match(css, /position: sticky; z-index: 2; left: 0/);
  assert.match(css, /left: 82px/);
  assert.match(css, /right: 0/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(page, /nameSi\s*\}/);
});
