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
  acknowledgeMaintenancePeriod,
  clearMaintenanceAcknowledgement,
  hasMaintenanceAcknowledgement,
  MAINTENANCE_ACKNOWLEDGEMENT_KEY,
} from '../src/lib/maintenance.ts';

const period = '2026-11-27T10:00:00.000Z';
const acknowledgement = { userId: 'superadmin-1', role: 'superadmin', enabledAt: period };

function fakeStorage(initial = null) {
  const values = new Map();
  if (initial !== null) values.set(MAINTENANCE_ACKNOWLEDGEMENT_KEY, initial);
  return {
    values,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
  };
}

test('maintenance covers every role until superadmin acknowledges the active period', () => {
  for (const role of ['superadmin', 'admin', 'user', 'viewer']) {
    assert.equal(shouldShowMaintenance({ enabled: true, role, pathname: '/sales/new' }), true);
  }
  assert.equal(shouldShowMaintenance({ enabled: true, role: 'superadmin', pathname: '/sales/new', acknowledged: true }), false);
  assert.equal(shouldShowMaintenance({ enabled: true, role: 'admin', pathname: '/sales/new', acknowledged: true }), true);
});

test('login remains open, maintenance page remains reachable, and deactivation returns to the app', () => {
  assert.equal(shouldShowMaintenance({ enabled: true, role: 'user', pathname: '/login' }), false);
  assert.equal(shouldShowMaintenance({ enabled: true, role: 'superadmin', pathname: '/maintenance', acknowledged: true }), true);
  assert.equal(shouldShowMaintenance({ enabled: false, role: 'user', pathname: '/sales' }), false);
  assert.equal(shouldShowAvailabilityScreen({ availability: 'available', role: 'superadmin', pathname: '/sales', acknowledged: true }), false);
});

test('session acknowledgement is scoped to identity, superadmin role, and enabledAt period', () => {
  const storage = fakeStorage();
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, storage), true);
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), true);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, userId: 'different-user' }, storage), false);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, role: 'admin' }, storage), false);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, enabledAt: '2026-11-27T10:15:00.000Z' }, storage), false);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, enabledAt: 'invalid' }, storage), false);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, enabledAt: '2026-11-27T10:00:00Z' }, storage), false);
});

test('acknowledgement tolerates message and ETA updates and clears on logout or a new period', () => {
  const storage = fakeStorage();
  acknowledgeMaintenancePeriod(acknowledgement, storage);
  const samePeriodAfterMessageAndEtaUpdate = { userId: acknowledgement.userId, role: acknowledgement.role, enabledAt: acknowledgement.enabledAt };
  assert.equal(hasMaintenanceAcknowledgement(samePeriodAfterMessageAndEtaUpdate, storage), true);
  assert.equal(hasMaintenanceAcknowledgement({ ...samePeriodAfterMessageAndEtaUpdate, enabledAt: '2026-11-27T10:01:00.000Z' }, storage), false);
  clearMaintenanceAcknowledgement(storage);
  assert.equal(storage.values.has(MAINTENANCE_ACKNOWLEDGEMENT_KEY), false);
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), false);
});

test('unavailable or malformed session storage fails closed without throwing', () => {
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, null), false);
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, null), false);
  assert.doesNotThrow(() => clearMaintenanceAcknowledgement(null));
  const malformed = fakeStorage('{not-json');
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, malformed), false);
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, throwing), false);
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, throwing), false);
  assert.doesNotThrow(() => clearMaintenanceAcknowledgement(throwing));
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

test('unavailable status fails closed even with a saved acknowledgement', () => {
  for (const availability of ['maintenance', 'status-unavailable', 'network-error']) {
    assert.equal(shouldShowAvailabilityScreen({ availability, role: 'superadmin', pathname: '/settings' }), true);
    assert.equal(shouldShowAvailabilityScreen({ availability, role: 'superadmin', pathname: '/settings', acknowledged: true }), availability !== 'maintenance');
    assert.equal(shouldShowAvailabilityScreen({ availability, role: 'user', pathname: '/login' }), false);
    assert.equal(shouldShowAvailabilityScreen({ availability, role: 'superadmin', pathname: '/maintenance', acknowledged: true }), true);
  }
  assert.equal(shouldShowAvailabilityScreen({ availability: 'unknown', role: 'superadmin', pathname: '/sales' }), true);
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
  assert.match(boundary, /content\.inert = Boolean\(showAvailabilityScreen \|\| standalone\)/);
  assert.match(boundary, /clearMaintenanceAcknowledgement\(\)/);
  assert.match(boundary, /availability === 'maintenance' && hasCurrentAcknowledgement/);
  assert.match(boundary, /!standalone && availability === 'maintenance'/);
  assert.match(boundary, /setInterval\(\(\) => void refresh\(\), 15_000\)/);
  assert.match(boundary, /window\.clearInterval\(timer\)/);
});

test('superadmin warning uses the shared accessible modal and exact warning copy', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const modal = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8');
  assert.match(page, /user\?\.role === 'superadmin'/);
  assert.match(page, /Go to Dashboard/);
  assert.match(page, /title="Maintenance Warning"/);
  assert.match(page, /The system is currently under maintenance\. You may inspect authorized records, but business data changes are temporarily disabled\./);
  assert.match(page, />Cancel<\/Button>/);
  assert.match(page, />I Understand, Continue<\/Button>/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /event\.key === 'Escape'/);
  assert.match(modal, /previousFocus\.focus\(\)/);
});

test('maintenance warning modal stacks above the full-screen maintenance boundary', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const pageCss = await readFile(new URL('../src/pages/MaintenancePage.css', import.meta.url), 'utf8');
  const modal = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8');
  assert.match(page, /className="maintenance-warning-modal"/);
  assert.match(page, /onClick=\{\(\) => \{ setAcknowledgementError\(''\); setWarningOpen\(true\); \}\}/);
  assert.match(modal, /modal-root fixed inset-0 z-50[\s\S]*\$\{className\}/);
  assert.match(pageCss, /\.modal-root\.maintenance-warning-modal\s*\{\s*z-index:\s*210\s*;\s*\}/);
});

test('application layout shows a persistent printable-safe maintenance banner with return action', async () => {
  const layout = await readFile(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  const banner = await readFile(new URL('../src/components/MaintenanceBanner.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/MaintenanceBanner.css', import.meta.url), 'utf8');
  assert.match(layout, /<MaintenanceBanner \/>/);
  assert.match(banner, /Maintenance Mode Active/);
  assert.match(banner, /Business data changes are temporarily disabled\./);
  assert.match(banner, /Return to Maintenance Page/);
  assert.match(css, /prefers|@media print/);
  assert.match(css, /@media print\s*\{[\s\S]*display:\s*none/);
});

test('direct maintenance route remains available and all other paths stay behind existing route guards', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const boundary = await readFile(new URL('../src/components/MaintenanceBoundary.tsx', import.meta.url), 'utf8');
  assert.match(app, /<Route path="\/maintenance"/);
  assert.match(app, /<Protected>/);
  assert.match(boundary, /navigate\(user \? '\/' : '\/login', \{ replace: true \}\)/);
  assert.match(boundary, /navigate\('\/', \{ replace: true \}\)/);
  assert.match(boundary, /if \(standalone\) \{[\s\S]*clearMaintenanceAcknowledgement/);
});

test('maintenance mutation failures tell users the request was not saved', async () => {
  const client = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  const boundary = await readFile(new URL('../src/components/MaintenanceBoundary.tsx', import.meta.url), 'utf8');
  assert.match(client, /method: \(init\?\.method \?\? 'GET'\)\.toUpperCase\(\)/);
  assert.match(boundary, /Maintenance is active\. The requested change was not saved\./);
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
