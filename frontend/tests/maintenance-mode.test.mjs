import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { shouldShowMaintenance, isMaintenanceResponse } from '../src/lib/maintenance.ts';

test('maintenance screen covers business routes for all non-superadmin roles', () => {
  for (const role of ['admin', 'user', 'viewer']) {
    assert.equal(shouldShowMaintenance({ enabled: true, role, pathname: '/sales/new' }), true);
  }
});

test('login remains open and superadmin remains in the application', () => {
  assert.equal(shouldShowMaintenance({ enabled: true, role: 'user', pathname: '/login' }), false);
  assert.equal(shouldShowMaintenance({ enabled: true, role: 'superadmin', pathname: '/settings' }), false);
  assert.equal(shouldShowMaintenance({ enabled: false, role: 'user', pathname: '/sales' }), false);
});

test('only stable maintenance API responses trigger the frontend maintenance event', () => {
  assert.equal(isMaintenanceResponse({ code: 'MAINTENANCE_MODE' }), true);
  assert.equal(isMaintenanceResponse({ code: 'MAINTENANCE_STATUS_UNAVAILABLE' }), false);
  assert.equal(isMaintenanceResponse({ error: 'Service unavailable' }), false);
});

test('maintenance screen safely displays supplied message and honors reduced motion', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/MaintenancePage.css', import.meta.url), 'utf8');
  assert.match(page, /className="maintenance-message">\{message\}</);
  assert.match(page, /onClick=\{\(\) => void handleLogout\(\)\}/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
