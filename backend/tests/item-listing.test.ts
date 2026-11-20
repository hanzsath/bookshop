import assert from 'node:assert/strict';
import test from 'node:test';
import { buildItemListWhere, ItemListQuerySchema } from '../src/modules/items/item-listing.js';

test('item listing supports bounded pages and full-catalogue text search', () => {
  const page = ItemListQuerySchema.parse({ limit: '100', offset: '200', q: '  blue pen  ', studentBillingOnly: 'true' });
  assert.deepEqual(page, {
    limit: 100,
    offset: 200,
    q: '  blue pen  ',
    studentBillingOnly: 'true',
  });
  assert.deepEqual(buildItemListWhere(page), {
    isActive: true,
    studentBillingEnabled: true,
    OR: [
      { sku: { contains: 'blue pen', mode: 'insensitive' } },
      { nameEn: { contains: 'blue pen', mode: 'insensitive' } },
      { nameSi: { contains: 'blue pen', mode: 'insensitive' } },
    ],
  });
});

test('item listing keeps defaults and rejects unsafe page sizes and offsets', () => {
  assert.deepEqual(buildItemListWhere(ItemListQuerySchema.parse({})), { isActive: true });
  assert.deepEqual(buildItemListWhere(ItemListQuerySchema.parse({ includeInactive: 'true' })), {});
  assert.equal(ItemListQuerySchema.safeParse({ limit: '101' }).success, false);
  assert.equal(ItemListQuerySchema.safeParse({ offset: '1000001' }).success, false);
  assert.equal(ItemListQuerySchema.safeParse({ studentBillingOnly: 'yes' }).success, false);
});
