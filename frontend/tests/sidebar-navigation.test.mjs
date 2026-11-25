import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { filterSidebarItemsForRole, resolveActiveSidebarRoute } from '../src/components/sidebar-navigation.ts';

const routes = [
  { to: '/', end: true, name: 'Dashboard' },
  { to: '/sales/new', end: true, name: 'New Sale' },
  { to: '/sales', name: 'Sales' },
  { to: '/reports', name: 'Reports' },
  { to: '/reports/item-sales-summary', end: true, name: 'Item Sales Summary' },
  { to: '/exports', end: true, name: 'Hand Over Items' },
  { to: '/students', name: 'Students' },
  { to: '/other-invoices', name: 'Other Billing' },
  { to: '/items', name: 'Items' },
  { to: '/stock', name: 'Stock' },
  { to: '/companies', name: 'Companies' },
  { to: '/settings', name: 'General Settings' },
];

test('sidebar selects one most-specific item for dashboard, sales, reports, and exports routes', () => {
  const cases = [
    ['/', '/'],
    ['/sales/new', '/sales/new'],
    ['/sales', '/sales'],
    ['/sales/abc', '/sales'],
    ['/sales/abc/edit', '/sales'],
    ['/reports', '/reports'],
    ['/reports/item-sales-summary', '/reports/item-sales-summary'],
    ['/exports', '/exports'],
  ];
  for (const [path, expected] of cases) assert.equal(resolveActiveSidebarRoute(path, routes), expected, path);
});

test('sidebar matching normalizes trailing slashes, query strings, fragments, and nested paths', () => {
  assert.equal(resolveActiveSidebarRoute('/sales/abc/edit/?tab=items#top', routes), '/sales');
  assert.equal(resolveActiveSidebarRoute('/reports/item-sales-summary/?view=table#rows', routes), '/reports/item-sales-summary');
  assert.equal(resolveActiveSidebarRoute('/sales/new/more', routes), '/sales');
  assert.equal(resolveActiveSidebarRoute('/students/abc', routes), '/students');
  assert.equal(resolveActiveSidebarRoute('/other-invoices/abc/edit', routes), '/other-invoices');
  assert.equal(resolveActiveSidebarRoute('/settings/', routes), '/settings');
  assert.equal(resolveActiveSidebarRoute('/SALES/abc/edit', routes), '/sales');
  assert.equal(resolveActiveSidebarRoute('/salesman/abc', routes), null);
  assert.equal(resolveActiveSidebarRoute('/reports-extra', routes), null);
});

test('permission-filtered navigation resolves only among the links actually visible', () => {
  const visibleRoutes = routes.filter((route) => route.to !== '/sales/new' && route.to !== '/reports/item-sales-summary');
  assert.equal(resolveActiveSidebarRoute('/sales/new', visibleRoutes), '/sales');
  assert.equal(resolveActiveSidebarRoute('/reports/item-sales-summary', visibleRoutes), '/reports');
  const current = resolveActiveSidebarRoute('/sales/abc/edit', visibleRoutes);
  assert.equal(visibleRoutes.filter((route) => route.to === current).length, 1);
});

test('standard user omits Settings, Stock, and Companies regardless of explicit link permissions', () => {
  const visible = filterSidebarItemsForRole(routes, 'user');
  assert.deepEqual(visible.map(({ to }) => to), routes.map(({ to }) => to).filter((to) => !['/settings', '/stock', '/companies'].includes(to)));
  assert.equal(visible.some(({ to }) => to === '/companies'), false);
  assert.equal(resolveActiveSidebarRoute('/settings', visible), null);
  assert.equal(resolveActiveSidebarRoute('/stock', visible), null);
  assert.equal(resolveActiveSidebarRoute('/companies', visible), null);
});

test('superadmin, admin, and viewer retain unchanged visibility; remaining user permissions stay visible', () => {
  for (const role of ['superadmin', 'admin', 'viewer']) {
    assert.deepEqual(filterSidebarItemsForRole(routes, role), routes, role);
  }
  const customUserLinks = filterSidebarItemsForRole([
    { to: '/settings' }, { to: '/audit' }, { to: '/stock' }, { to: '/users' },
  ], 'user');
  assert.deepEqual(customUserLinks.map(({ to }) => to), ['/audit', '/users']);
});

test('active route selection considers only filtered entries in both sidebar render modes', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  assert.match(sidebar, /filterSidebarItemsForRole\(items, user\?\.role\)/);
  assert.match(sidebar, /const visibleItems = \[\.\.\.groups\.flatMap\(\(group\) => group\.items\), \.\.\.visibleSettingsItems\]/);
  assert.match(sidebar, /user\?\.role === 'user' \? \([\s\S]*title="More"/);
  for (const open of [true, false]) {
    const visible = filterSidebarItemsForRole(routes, 'user');
    assert.equal(resolveActiveSidebarRoute('/sales/new', visible), '/sales/new', `expanded=${open}`);
    assert.equal(visible.filter(({ to }) => to === resolveActiveSidebarRoute('/sales/new', visible)).length, 1);
  }
  assert.match(sidebar, /!item\.permission \|\| hasPermission\(user, item\.permission\)/);
  assert.match(sidebar, /if \(items\.length === 0\) return null/);
});

test('New Sale has an indigo inactive quick-action style and only receives current-page state when active', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(sidebar, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(sidebar, /item\.featured && active/);
  assert.match(sidebar, /is-inactive/);
  assert.match(css, /\.sidebar-nav-link-featured\.is-inactive:hover/);
  assert.match(css, /var\(--color-primary-soft/);
  assert.doesNotMatch(css, /green|success/i);
});
