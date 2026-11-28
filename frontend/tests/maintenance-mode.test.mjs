import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  availabilityAfterStatusFailure,
  isExpectedMaintenanceApiError,
  isMaintenanceResponse,
  isMaintenanceStatusUnavailableResponse,
  isValidMaintenanceStatusResponse,
  resolveMaintenanceBoundaryView,
  shouldClearMaintenanceAcknowledgementForStatus,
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
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'available', role: 'superadmin', pathname: '/sales', acknowledged: true }), 'application');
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

test('maintenance boundary distinguishes initialization, available, maintenance and unavailable views', () => {
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'unknown', role: 'user', pathname: '/sales' }), 'loading');
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'available', role: 'user', pathname: '/sales' }), 'application');
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'maintenance', role: 'user', pathname: '/sales' }), 'maintenance');
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'status-unavailable', role: 'user', pathname: '/sales' }), 'unavailable');
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'network-error', role: 'user', pathname: '/sales' }), 'unavailable');
  assert.equal(availabilityAfterStatusFailure('available', { code: 'MAINTENANCE_STATUS_UNAVAILABLE' }), 'status-unavailable');
  assert.equal(availabilityAfterStatusFailure('available', { error: 'offline' }), 'network-error');
  assert.equal(availabilityAfterStatusFailure('maintenance', { error: 'offline' }), 'maintenance');
});

test('maintenance status requires an explicit boolean and malformed status fails closed', () => {
  const validStatus = {
    enabled: false,
    message: 'Scheduled maintenance',
    enabledAt: null,
    estimatedEndAt: null,
    serverTime: '2026-11-27T10:00:00.000Z',
  };
  assert.equal(isValidMaintenanceStatusResponse(validStatus), true);
  for (const response of [
    null,
    undefined,
    {},
    { ...validStatus, enabled: 'false' },
    { ...validStatus, enabled: 0 },
    { ...validStatus, serverTime: 'invalid' },
    { ...validStatus, estimatedEndAt: 123 },
    'disabled',
  ]) {
    assert.equal(isValidMaintenanceStatusResponse(response), false);
  }
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'status-unavailable', role: 'user', pathname: '/sales' }), 'unavailable');
});

test('unknown, failed, and malformed status preserve a stored acknowledgement without granting access', () => {
  const storage = fakeStorage();
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, storage), true);

  for (const availability of ['unknown', 'network-error', 'status-unavailable']) {
    assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
      statusLoaded: false,
      role: 'superadmin',
      enabled: false,
      enabledAt: null,
    }), false);
    assert.equal(resolveMaintenanceBoundaryView({
      availability,
      role: 'superadmin',
      pathname: '/sales',
      acknowledged: hasMaintenanceAcknowledgement(acknowledgement, storage),
    }), availability === 'unknown' ? 'loading' : 'unavailable');
    assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), true);
  }
});

test('same-period authoritative recovery restores a valid acknowledgement after request failure', () => {
  const storage = fakeStorage();
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, storage), true);
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: false,
    role: 'superadmin',
    enabled: false,
    enabledAt: null,
  }), false);

  const recoveredStatus = { enabled: true, enabledAt: period };
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: true,
    role: 'superadmin',
    ...recoveredStatus,
  }), false);
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), true);
  assert.equal(resolveMaintenanceBoundaryView({
    availability: 'maintenance',
    role: 'superadmin',
    pathname: '/sales',
    acknowledged: hasMaintenanceAcknowledgement(acknowledgement, storage),
  }), 'application');
});

test('repeated status failures and a later active-period failure do not invalidate acknowledgement', () => {
  const storage = fakeStorage();
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, storage), true);
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
      statusLoaded: false,
      role: 'superadmin',
      enabled: false,
      enabledAt: null,
    }), false);
    assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), true);
  }

  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: true,
    role: 'superadmin',
    enabled: true,
    enabledAt: period,
  }), false);
  assert.equal(availabilityAfterStatusFailure('maintenance', { error: 'temporary failure' }), 'maintenance');
  assert.equal(availabilityAfterStatusFailure('maintenance', { code: 'MAINTENANCE_STATUS_UNAVAILABLE' }), 'status-unavailable');
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), true);
});

test('a different confirmed period rejects the old acknowledgement and reactivates the page', () => {
  const storage = fakeStorage();
  assert.equal(acknowledgeMaintenancePeriod(acknowledgement, storage), true);
  const newPeriod = { ...acknowledgement, enabledAt: '2026-11-27T10:30:00.000Z' };
  assert.equal(hasMaintenanceAcknowledgement(newPeriod, storage), false);
  clearMaintenanceAcknowledgement(storage);
  assert.equal(resolveMaintenanceBoundaryView({
    availability: 'maintenance',
    role: 'superadmin',
    pathname: '/sales',
    acknowledged: hasMaintenanceAcknowledgement(newPeriod, storage),
  }), 'maintenance');
});

test('only authoritative disabled status clears acknowledgement; auth invalidation stays independent', () => {
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: false,
    role: 'superadmin',
    enabled: false,
    enabledAt: null,
  }), false);
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: true,
    role: 'superadmin',
    enabled: false,
    enabledAt: null,
  }), true);
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: true,
    role: 'admin',
    enabled: true,
    enabledAt: period,
  }), true);
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: false,
    role: 'admin',
    enabled: false,
    enabledAt: null,
  }), true);
  assert.equal(shouldClearMaintenanceAcknowledgementForStatus({
    statusLoaded: true,
    role: 'superadmin',
    enabled: true,
    enabledAt: period,
  }), false);

  const storage = fakeStorage();
  acknowledgeMaintenancePeriod(acknowledgement, storage);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, userId: 'different-user' }, storage), false);
  assert.equal(hasMaintenanceAcknowledgement({ ...acknowledgement, role: 'admin' }, storage), false);
  clearMaintenanceAcknowledgement(storage);
  assert.equal(hasMaintenanceAcknowledgement(acknowledgement, storage), false);
});

test('unavailable status fails closed even with a saved acknowledgement', () => {
  for (const availability of ['maintenance', 'status-unavailable', 'network-error']) {
    const view = resolveMaintenanceBoundaryView({ availability, role: 'superadmin', pathname: '/settings' });
    assert.equal(view, availability === 'maintenance' ? 'maintenance' : 'unavailable');
    assert.equal(resolveMaintenanceBoundaryView({ availability, role: 'superadmin', pathname: '/settings', acknowledged: true }), availability === 'maintenance' ? 'application' : 'unavailable');
    assert.equal(resolveMaintenanceBoundaryView({ availability, role: 'user', pathname: '/login' }), 'application');
    assert.equal(resolveMaintenanceBoundaryView({ availability, role: 'superadmin', pathname: '/maintenance', acknowledged: true }), availability === 'maintenance' ? 'maintenance' : 'unavailable');
  }
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'unknown', role: 'superadmin', pathname: '/sales' }), 'loading');
});

test('status recovery returns ordinary users to the application without redirecting', () => {
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'available', role: 'user', pathname: '/sales/new' }), 'application');
  assert.equal(resolveMaintenanceBoundaryView({ availability: 'maintenance', role: 'user', pathname: '/sales/new' }), 'maintenance');
});

test('maintenance screen safely displays supplied message and honors reduced motion', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/MaintenancePage.css', import.meta.url), 'utf8');
  assert.match(page, /Service temporarily unavailable/);
  assert.match(page, /Try again/);
  assert.match(page, /: message;/);
  assert.match(page, /<p className="maintenance-message">\{displayedMessage\}<\/p>/);
  assert.match(page, /onClick=\{\(\) => void handleLogout\(\)\}/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /white-space:\s*pre-wrap/);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
});

test('boundary only mounts permitted routes and preserves a single status poll', async () => {
  const boundary = await readFile(new URL('../src/components/MaintenanceBoundary.tsx', import.meta.url), 'utf8');
  assert.match(boundary, /<div ref=\{contentRef\}>\{canRenderApplication \? children : null\}<\/div>/);
  assert.match(boundary, /if \(refreshInFlight\.current\) \{/);
  assert.equal((boundary.match(/setInterval\(/g) ?? []).length, 1);
  assert.match(boundary, /window\.clearInterval\(timer\)/);
  assert.match(boundary, /api\.get<unknown>\('\/maintenance\/status', \{ signal: controller\.signal \}\)/);
  assert.match(boundary, /refreshController\.current\?\.abort\(\)/);
  assert.match(boundary, /statusRequestVersion\.current \+= 1/);
  assert.match(boundary, /void refresh\(true\)/);
  assert.match(boundary, /content\.inert = Boolean\(!canRenderApplication \|\| standalone\)/);
  assert.match(boundary, /clearMaintenanceAcknowledgement\(\)/);
  assert.match(boundary, /availability === 'maintenance' && hasCurrentAcknowledgement/);
  assert.match(boundary, /!standalone && availability === 'maintenance'/);
  assert.match(boundary, /setInterval\(\(\) => void refresh\(\), 15_000\)/);
  assert.match(boundary, /window\.clearInterval\(timer\)/);
});

test('boundary does not render maintenance or protected content before valid status and ignores stale responses', async () => {
  const boundary = await readFile(new URL('../src/components/MaintenanceBoundary.tsx', import.meta.url), 'utf8');
  const statusValidationIndex = boundary.indexOf('if (!isValidMaintenanceStatusResponse(response))');
  const validStatusIndex = boundary.indexOf('const next = response as Status;', statusValidationIndex);
  const requestCatchIndex = boundary.indexOf('} catch (error) {', validStatusIndex);
  const requestEndIndex = boundary.indexOf('\n      }\n    })();', requestCatchIndex);
  assert.match(boundary, /const boundaryView = resolveMaintenanceBoundaryView/);
  assert.match(boundary, /boundaryView === 'maintenance'/);
  assert.match(boundary, /boundaryView === 'loading'/);
  assert.match(boundary, /boundaryView === 'unavailable'/);
  assert.match(boundary, /requestVersion !== statusRequestVersion\.current/);
  assert.match(boundary, /if \(!isValidMaintenanceStatusResponse\(response\)\)/);
  assert.match(boundary, /void refresh\(true\)/);
  assert.equal((boundary.match(/setStatusLoaded\(true\)/g) ?? []).length, 1);
  assert.doesNotMatch(boundary.slice(statusValidationIndex, validStatusIndex), /setStatusLoaded\(true\)/);
  assert.doesNotMatch(boundary.slice(requestCatchIndex, requestEndIndex), /setStatusLoaded\(true\)/);
  assert.ok(boundary.indexOf('if (requestVersion !== statusRequestVersion.current) return;') < statusValidationIndex);
  assert.match(boundary, /if \(authLoading\) return;[\s\S]*?if \(!user\) \{[\s\S]*?clearMaintenanceAcknowledgement\(\)/);
  assert.match(boundary, /shouldClearMaintenanceAcknowledgementForStatus\(\{[\s\S]*?statusLoaded,[\s\S]*?if \(!valid\) clearMaintenanceAcknowledgement\(\)/);
  assert.doesNotMatch(boundary, /publishAvailability\('unknown'\)/);
  assert.equal((boundary.match(/setInterval\(/g) ?? []).length, 1);
});

test('superadmin warning uses the shared accessible modal and exact warning copy', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const modal = await readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8');
  assert.match(page, /user\?\.role === 'superadmin'/);
  assert.match(page, /Administrator access/);
  assert.match(page, /onGoToDashboard &&/);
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
