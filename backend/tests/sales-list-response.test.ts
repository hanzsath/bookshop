import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSalesListResponse, mayIncludeCompletedSalesValue } from '../src/modules/sales/sales-list-response.js';

test('standard users never receive the completed sales aggregate, even with finance permission', () => {
  assert.equal(mayIncludeCompletedSalesValue('user', true), false);
  const sale = { id: 'sale-1', grandTotal: '125.00' };
  const response = buildSalesListResponse({
    items: [sale], total: 1, limit: 50, offset: 0,
    counts: { all: 1, completed: 1, void: 0 },
  }, null);

  assert.equal('completedValue' in response, false);
  assert.equal(response.items[0]?.grandTotal, '125.00');
  assert.deepEqual(response.counts, { all: 1, completed: 1, void: 0 });
});

test('aggregate is returned only to non-standard roles with finance permission', () => {
  for (const role of ['superadmin', 'admin', 'viewer']) {
    assert.equal(mayIncludeCompletedSalesValue(role, true), true);
    assert.equal(mayIncludeCompletedSalesValue(role, false), false);
  }
  assert.equal(mayIncludeCompletedSalesValue('user', false), false);
});

test('response omits aggregate when unavailable and preserves it when authorized', () => {
  const base = {
    items: [{ grandTotal: '782.00' }],
    total: 1,
    limit: 50,
    offset: 0,
    counts: { all: 1, completed: 1, void: 0 },
  };

  const restricted = buildSalesListResponse(base, null);
  const authorized = buildSalesListResponse(base, '782.00');
  assert.equal(Object.hasOwn(restricted, 'completedValue'), false);
  assert.equal(authorized.completedValue, '782.00');
  assert.equal(authorized.items[0]?.grandTotal, '782.00');
});
