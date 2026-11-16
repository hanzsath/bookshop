import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveGarmentDaysDraft } from '../src/lib/salary-draft.ts';

test('fills a zero or missing garment-day count from attendance for editable salaries', () => {
  assert.equal(resolveGarmentDaysDraft(0, 4, 'unpaid'), 4);
  assert.equal(resolveGarmentDaysDraft(undefined, 2, 'cancelled'), 2);
});

test('preserves a saved garment-day count when it is present', () => {
  assert.equal(resolveGarmentDaysDraft(3, 4, 'unpaid'), 3);
});

test('preserves paid salary values instead of applying current attendance', () => {
  assert.equal(resolveGarmentDaysDraft(0, 4, 'paid'), 0);
  assert.equal(resolveGarmentDaysDraft(undefined, 4, 'paid'), 0);
});
