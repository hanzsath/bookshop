import test from 'node:test';
import assert from 'node:assert/strict';
import { buildItemSalesSummaryQuery, formatItemColumnLabel } from '../src/pages/item-sales-summary-model.ts';
import { isAdminOrSuperadminRole, ITEM_SALES_SUMMARY_ROLES, roleAllowed } from '../src/lib/item-sales-summary-access.ts';

test('item summary query defaults preserve All Time and apply both searches', () => {
  const query = new URLSearchParams(buildItemSalesSummaryQuery({
    preset: 'all_time', from: '', to: '', companySearch: ' Alpha ', itemSearch: 'Pen',
  }));
  assert.equal(query.get('preset'), 'all_time');
  assert.equal(query.get('companySearch'), 'Alpha');
  assert.equal(query.get('itemSearch'), 'Pen');
});

test('custom date range requires both dates in ascending order', () => {
  assert.equal(buildItemSalesSummaryQuery({ preset: 'custom', from: '', to: '', companySearch: '', itemSearch: '' }), null);
  assert.equal(buildItemSalesSummaryQuery({ preset: 'custom', from: '2026-02-02', to: '2026-02-01', companySearch: '', itemSearch: '' }), null);
  const query = new URLSearchParams(buildItemSalesSummaryQuery({ preset: 'custom', from: '2026-01-31', to: '2026-02-01', companySearch: '', itemSearch: '' }));
  assert.equal(query.get('from'), '2026-01-31');
  assert.equal(query.get('to'), '2026-02-01');
});

test('item labels include bilingual names and SKU so same-name items stay distinguishable', () => {
  assert.equal(formatItemColumnLabel({ nameSi: 'පෑන', nameEn: 'Pen', sku: '001' }), 'පෑන / Pen · 001');
  assert.equal(formatItemColumnLabel({ nameSi: '', nameEn: 'Book', sku: 'B-1' }), 'Book · B-1');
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
