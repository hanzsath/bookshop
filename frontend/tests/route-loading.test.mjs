import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isRouteChunkLoadError } from '../src/lib/route-chunk-error.ts';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const layout = await readFile(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
const routeContent = await readFile(new URL('../src/components/RouteContent.tsx', import.meta.url), 'utf8');
const routeContentCss = await readFile(new URL('../src/components/RouteContent.css', import.meta.url), 'utf8');

const routePaths = [
  '/login', '/maintenance', '/', '/alerts', '/companies', '/students', '/students/new',
  '/students/:id', '/items', '/stock', '/sales', '/sales/new', '/sales/:id/edit',
  '/sales/:id', '/other-invoices', '/other-invoices/new', '/other-invoices/:id/edit',
  '/other-invoices/:id', '/reports', '/reports/item-sales-summary', '/exports',
  '/employees', '/salaries', '/attendance', '/audit', '/settings', '/users', '/permissions',
];

const lazyPages = [
  'DashboardPage', 'AlertsPage', 'CompaniesPage', 'StudentsPage', 'StudentCreatePage',
  'StudentDetailPage', 'ItemsPage', 'StockPage', 'SalesPage', 'NewSalePage', 'SaleEditPage',
  'BillPage', 'UsersPage', 'PermissionsPage', 'EmployeesPage', 'ReportsPage', 'AuditPage',
  'SettingsPage', 'SalariesPage', 'AttendancePage', 'OtherInvoicesPage',
  'OtherInvoiceCreatePage', 'OtherInvoiceDetailPage', 'ExportsPage', 'ItemSalesSummaryPage',
];

test('preserves all 28 declared URL routes and expected page modules', () => {
  const declared = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(declared.length + 1, routePaths.length, 'the index route accounts for the additional URL');
  assert.deepEqual(declared, routePaths.filter((path) => path !== '/'));
  assert.match(app, /<Route index element=\{<DashboardPage \/>\} \/>/);
  for (const page of lazyPages) {
    assert.match(app, new RegExp(`const ${page} = lazy\\(\\(\\) => import\\('./pages/${page}'\\)\\)`), page);
  }
  assert.match(app, /import LoginPage from '\.\/pages\/LoginPage'/);
  assert.doesNotMatch(app, /const LoginPage = lazy/);
});

test('retains authentication, role and permission guards around lazy route elements', () => {
  assert.match(app, /<Protected>[\s\S]*?<Layout \/>[\s\S]*?<\/Protected>/);
  assert.match(app, /<CompanyPermissionOnly permission="students:edit"><StudentCreatePage \/><\/CompanyPermissionOnly>/);
  assert.match(app, /<CompanyPermissionOnly permission="sales:create"><NewSalePage \/><\/CompanyPermissionOnly>/);
  assert.match(app, /<PermissionOnly permission="items:edit">[\s\S]*?<ItemsPage \/>/);
  assert.match(app, /<PermissionOnly permission="reports:view">[\s\S]*?<ReportsPage \/>/);
  assert.match(app, /<PermissionOnly permission="settings:edit">[\s\S]*?<SettingsPage \/>/);
  assert.match(app, /<AdminOnly>[\s\S]*?<ItemSalesSummaryPage \/>[\s\S]*?<\/AdminOnly>/);
  assert.match(app, /<AdminOnly>[\s\S]*?<PermissionsPage \/>[\s\S]*?<\/AdminOnly>/);
  assert.match(app, /permission === 'settings:edit' && hasPermission\(user, 'other-invoices:settings'\)/);
});

test('keeps the authenticated application shell mounted around route suspension', () => {
  assert.match(layout, /<Header/);
  assert.match(layout, /<Sidebar/);
  assert.match(layout, /<RouteContent routeKey=\{pathname\}>\s*<Outlet \/>\s*<\/RouteContent>/);
  assert.match(routeContent, /<Suspense fallback=\{<RouteLoadingFallback \/>\}>/);
  assert.match(routeContent, /role="status" aria-live="polite" aria-label="Loading page"/);
  assert.match(routeContentCss, /prefers-reduced-motion: reduce/);
});

test('recognizes dynamic chunk failures without classifying ordinary API errors as chunk failures', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: /assets/page.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/page.css',
    'error loading dynamically imported module',
  ]) assert.equal(isRouteChunkLoadError(new TypeError(message)), true, message);
  assert.equal(isRouteChunkLoadError(Object.assign(new Error('Chunk failed'), { name: 'ChunkLoadError' })), true);
  assert.equal(isRouteChunkLoadError(new Error('Request failed with status 503')), false);
  assert.equal(isRouteChunkLoadError(new Error('Invalid user input')), false);
});

test('chunk recovery is manual and does not implement an automatic reload loop', () => {
  assert.match(routeContent, /onClick=\{\(\) => window\.location\.reload\(\)\}/);
  assert.doesNotMatch(routeContent, /componentDidCatch\([^)]*\): void \{[^}]*window\.location\.reload/);
  assert.match(routeContent, /Reloading may discard unsaved changes/);
  assert.match(routeContent, /This page could not be loaded/);
});
