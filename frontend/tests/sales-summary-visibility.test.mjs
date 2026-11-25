import test from 'node:test';
import assert from 'node:assert/strict';
import { canShowCompletedSalesValue } from '../src/pages/sales-summary-visibility.ts';

test('standard users never see completed sales value, even with a finance permission entry', () => {
  assert.equal(canShowCompletedSalesValue({ role: 'user', permissions: ['finance:view'] }), false);
});

test('other roles see the card only when finance:view is granted', () => {
  for (const role of ['superadmin', 'admin', 'viewer']) {
    assert.equal(canShowCompletedSalesValue({ role, permissions: ['finance:view'] }), true);
    assert.equal(canShowCompletedSalesValue({ role, permissions: [] }), false);
  }
  assert.equal(canShowCompletedSalesValue(null), false);
});
