import assert from 'node:assert/strict';
import test from 'node:test';
import { AuditQuerySchema } from '../src/modules/audit/audit-rules.js';
import { OptionalSearchTextSchema } from '../src/lib/query-bounds.js';

test('optional search text allows the established 100-character limit', () => {
  assert.equal(OptionalSearchTextSchema.parse(undefined), undefined);
  assert.equal(OptionalSearchTextSchema.parse('q'.repeat(100)).length, 100);
  assert.equal(OptionalSearchTextSchema.safeParse('q'.repeat(101)).success, false);
});

test('audit search and filters have bounded text and pagination', () => {
  const valid = AuditQuerySchema.parse({ q: 'login', action: 'auth.', entityType: 'auth', offset: '1000000' });
  assert.equal(valid.offset, 1_000_000);

  for (const query of [
    { q: 'q'.repeat(101) },
    { action: 'a'.repeat(101) },
    { entityType: 'e'.repeat(101) },
    { offset: '1000001' },
  ]) {
    assert.equal(AuditQuerySchema.safeParse(query).success, false);
  }
});
