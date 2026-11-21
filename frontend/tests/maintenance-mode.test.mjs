import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  availabilityAfterStatusFailure,
  isExpectedMaintenanceApiError,
  isMaintenanceResponse,
  isMaintenanceStatusUnavailableResponse,
  shouldShowAvailabilityScreen,
  shouldShowMaintenance,
} from '../src/lib/maintenance.ts';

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

test('maintenance and status-unavailable responses are recognized separately', () => {
  assert.equal(isMaintenanceResponse({ code: 'MAINTENANCE_MODE' }), true);
  assert.equal(isMaintenanceResponse({ code: 'MAINTENANCE_STATUS_UNAVAILABLE' }), false);
  assert.equal(isMaintenanceStatusUnavailableResponse({ code: 'MAINTENANCE_STATUS_UNAVAILABLE' }), true);
  assert.equal(isMaintenanceStatusUnavailableResponse({ code: 'MAINTENANCE_MODE' }), false);
  assert.equal(isMaintenanceStatusUnavailableResponse({ error: 'Network down' }), false);
  assert.equal(isMaintenanceResponse({ error: 'Service unavailable' }), false);
});

test('expected maintenance API errors are recognized without suppressing ordinary failures', () => {
  assert.equal(isExpectedMaintenanceApiError({ body: { code: 'MAINTENANCE_MODE' } }), true);
  assert.equal(isExpectedMaintenanceApiError({ body: { code: 'MAINTENANCE_STATUS_UNAVAILABLE' } }), true);
  assert.equal(isExpectedMaintenanceApiError({ body: { error: 'Internal server error' }, status: 500 }), false);
  assert.equal(isExpectedMaintenanceApiError(new TypeError('Failed to fetch')), false);
});

test('availability state distinguishes enabled, unavailable, disabled, and network failure', () => {
  assert.equal(shouldShowAvailabilityScreen({ availability: 'maintenance', role: 'user', pathname: '/sales' }), true);
  assert.equal(shouldShowAvailabilityScreen({ availability: 'status-unavailable', role: 'user', pathname: '/sales' }), true);
  assert.equal(shouldShowAvailabilityScreen({ availability: 'available', role: 'user', pathname: '/sales' }), false);
  assert.equal(availabilityAfterStatusFailure('available', { code: 'MAINTENANCE_STATUS_UNAVAILABLE' }), 'status-unavailable');
  assert.equal(availabilityAfterStatusFailure('available', { error: 'offline' }), 'network-error');
  assert.equal(availabilityAfterStatusFailure('maintenance', { error: 'offline' }), 'maintenance');
});

test('login and authenticated superadmin recovery remain accessible in every unavailable state', () => {
  for (const availability of ['maintenance', 'status-unavailable', 'network-error']) {
    assert.equal(shouldShowAvailabilityScreen({ availability, role: 'superadmin', pathname: '/settings' }), false);
    assert.equal(shouldShowAvailabilityScreen({ availability, role: 'user', pathname: '/login' }), false);
  }
});

test('status recovery returns ordinary users to the application without redirecting', () => {
  assert.equal(shouldShowAvailabilityScreen({ availability: 'available', role: 'user', pathname: '/sales/new' }), false);
  assert.equal(shouldShowAvailabilityScreen({ availability: 'maintenance', role: 'user', pathname: '/sales/new' }), true);
});

test('maintenance screen safely displays supplied message and honors reduced motion', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/MaintenancePage.css', import.meta.url), 'utf8');
  assert.match(page, /Service temporarily unavailable/);
  assert.match(page, /Retry now/);
  assert.match(page, /: message\}/);
  assert.match(page, /onClick=\{\(\) => void handleLogout\(\)\}/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('boundary keeps routes mounted while covering them and deduplicates refreshes', async () => {
  const boundary = await readFile(new URL('../src/components/MaintenanceBoundary.tsx', import.meta.url), 'utf8');
  assert.match(boundary, /<div ref=\{contentRef\}>\{children\}<\/div>/);
  assert.match(boundary, /refreshInFlight\.current\) return refreshInFlight\.current/);
  assert.equal((boundary.match(/setInterval\(/g) ?? []).length, 1);
  assert.match(boundary, /window\.clearInterval\(timer\)/);
  assert.match(boundary, /content\.inert = Boolean\(showAvailabilityScreen\)/);
});

test('API client broadcasts both maintenance and status-unavailable business responses', async () => {
  const client = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  assert.match(client, /isExpectedMaintenanceResponse\(body\)/);
  assert.match(client, /window\.dispatchEvent\(new CustomEvent\('bookshop:maintenance'/);
  assert.match(client, /code: body\.code/);
});

test('global company loading handles maintenance rejections and reports genuine failures', async () => {
  const source = await readFile(new URL('../src/lib/company.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(isExpectedMaintenanceApiError\(error\)\) \{[\s\S]*?return;/);
  assert.match(source, /void reloadRef\.current\(\)\s*\.catch\(reportFailure\)/);
  assert.match(source, /getServiceAvailability\(\)/);
  assert.match(source, /availability === 'available'[\s\S]*?maintenanceBlocked\.current/);
  assert.match(source, /toast\.error\(/);
  assert.match(source, /throw error/);
});

test('low-stock background polling waits for service state and pauses during maintenance', async () => {
  const source = await readFile(new URL('../src/lib/useAlertsCount.ts', import.meta.url), 'utf8');
  assert.match(source, /serviceAvailability !== 'available' && user\?\.role !== 'superadmin'/);
  assert.match(source, /bookshop:maintenance-status/);
  assert.match(source, /bookshop:maintenance/);
  assert.match(source, /getServiceAvailability\(\)/);
  assert.match(source, /catch \{/);
  assert.match(source, /window\.clearInterval\(interval\)/);
  assert.match(source, /user\?\.role === 'superadmin'/);
});

test('shared API client still rejects ordinary HTTP errors for callers to report', async () => {
  const client = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  assert.match(client, /throw Object\.assign\(new Error\(body\.error \|\| res\.statusText\)/);
});

test('maintenance settings use the authenticated API and reload authoritative state after uncertain saves', async () => {
  const page = await readFile(new URL('../src/pages/SettingsPage.tsx', import.meta.url), 'utf8');
  const client = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  assert.match(page, /api\.put<MaintenanceSettings>\('\/maintenance\/settings'/);
  assert.match(page, /confirmed \? \{ confirmed: true \}/);
  assert.match(page, /if \(maintenanceSaving\) return/);
  assert.match(page, /api\.get<MaintenanceSettings>\('\/maintenance\/settings'/);
  assert.match(page, /review them before retrying/);
  assert.match(client, /credentials: 'include'/);
});
