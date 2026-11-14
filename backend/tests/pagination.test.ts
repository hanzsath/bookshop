import assert from 'node:assert/strict';
import test from 'node:test';
import { PaginationQuerySchema } from '../src/lib/pagination.js';

test('pagination defaults to 50 records at offset zero', () => {
  assert.deepEqual(PaginationQuerySchema.parse({}), {
    limit: 50,
    offset: 0,
  });
});

test('pagination accepts supported page sizes and numeric query strings', () => {
  for (const limit of [20, 50, 100]) {
    assert.deepEqual(
      PaginationQuerySchema.parse({ limit: String(limit), offset: '40' }),
      { limit, offset: 40 },
    );
  }
});

test('pagination rejects invalid limits and offsets', () => {
  for (const query of [
    { limit: '0' },
    { limit: '101' },
    { limit: '1.5' },
    { offset: '-1' },
    { offset: '1.5' },
    { offset: '10000001' },
  ]) {
    assert.equal(PaginationQuerySchema.safeParse(query).success, false);
  }
});
