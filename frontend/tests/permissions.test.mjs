import test from 'node:test';
import assert from 'node:assert/strict';
import { hasPermission } from '../src/lib/permissions.ts';

test('action visibility uses the effective grant regardless of the role label', () => {
  assert.equal(hasPermission({ role: 'viewer', permissions: ['items:edit'] }, 'items:edit'), true);
  assert.equal(hasPermission({ role: 'admin', permissions: [] }, 'items:edit'), false);
  assert.equal(hasPermission({ role: 'superadmin', permissions: ['users:manage'] }, 'users:manage'), true);
  assert.equal(hasPermission({ role: 'user', permissions: ['stock:adjust'] }, 'stock:adjust'), true);
  assert.equal(hasPermission(null, 'stock:adjust'), false);
});
