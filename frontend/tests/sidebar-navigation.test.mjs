import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { filterSidebarItemsForRole, resolveActiveSidebarRoute } from '../src/components/sidebar-navigation.ts';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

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

test('superadmin and admin retain unchanged visibility; Viewer sees only Sales and Students', () => {
  for (const role of ['superadmin', 'admin']) {
    assert.deepEqual(filterSidebarItemsForRole(routes, role), routes, role);
  }
  assert.deepEqual(
    filterSidebarItemsForRole(routes, 'viewer').map(({ to }) => to),
    ['/sales', '/students'],
  );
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

test('Viewer frontend route boundary permits only Sales and Students list/detail routes', async () => {
  const { isViewerFrontendPathAllowed } = await import('../src/components/sidebar-navigation.ts');
  const allowed = ['/sales', '/students', '/sales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '/students/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
  const denied = ['/', '/dashboard', '/companies', '/items', '/stock', '/sales/new', '/sales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/edit', '/students/new', '/reports', '/exports', '/users', '/settings'];
  for (const path of allowed) assert.equal(isViewerFrontendPathAllowed(path), true, path);
  for (const path of denied) assert.equal(isViewerFrontendPathAllowed(path), false, path);
});

test('Viewer UI shows search, hides write, invoice PDF and alert actions, and retains account/company controls', async () => {
  const [app, sales, bill, header] = await Promise.all([
    read('../src/App.tsx'), read('../src/pages/SalesPage.tsx'),
    read('../src/pages/BillPage.tsx'), read('../src/components/Header.tsx'),
  ]);
  assert.match(app, /<ViewerRouteBoundary>[\s\S]*<Layout \/>[\s\S]*<\/ViewerRouteBoundary>/);
  assert.match(sales, /actions=\{!isViewer &&/);
  assert.match(sales, /\{!isViewer && <button[\s\S]*Download bill PDF/);
  assert.match(bill, /\{user\?\.role !== 'viewer' && <button[\s\S]*Export PDF/);
  assert.match(header, /<GlobalSearch \/>/);
  assert.doesNotMatch(header, /!isViewer && <div[\s\S]*<GlobalSearch \/>/);
  assert.match(header, /!isViewer && <Link[\s\S]*to="\/alerts"/);
  assert.match(header, /Account menu/);
  assert.match(header, /Switch company/);
});

test('New Sale has an indigo inactive quick-action style and only receives current-page state when active', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(sidebar, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(sidebar, /item\.featured && active/);
  assert.match(sidebar, /is-inactive/);
  assert.match(css, /\.sidebar-nav-item\.sidebar-nav-link-featured\.is-inactive:hover/);
  assert.match(css, /var\(--color-primary-soft/);
  assert.doesNotMatch(css, /green|success/i);
});

test('sidebar keeps the existing destinations and six navigation groups in order', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const destinations = [...sidebar.matchAll(/\bto: '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(destinations, [
    '/', '/sales/new', '/sales', '/other-invoices', '/students', '/items', '/stock',
    '/reports', '/reports/item-sales-summary', '/exports', '/companies', '/employees',
    '/salaries', '/attendance', '/audit', '/settings', '/users', '/permissions',
  ]);

  const groupBlock = sidebar.match(/const groups: NavGroup\[\] = \[([\s\S]*?)\n  \];/)?.[1];
  assert.ok(groupBlock);
  assert.deepEqual([...groupBlock.matchAll(/title: '([^']+)'/g)].map((match) => match[1]), [
    'Workspace', 'Sales', 'People', 'Inventory', 'Insights', 'Administration',
  ]);
  assert.match(sidebar, /title="More"/);
  assert.match(sidebar, /title="Settings"|label: 'General Settings'/);
});

test('expanded and collapsed dimensions, accessible collapsed names, and 44px rows remain', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(sidebar, /open\s*\?\s*'w-60'\s*:\s*'w-\[72px\]'/);
  assert.match(sidebar, /w-\[min\(18rem,calc\(100vw-3rem\)\)\]/);
  assert.match(sidebar, /aria-label=\{!open \? item\.label : undefined\}/);
  assert.match(sidebar, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(sidebar, /min-h-11/);
  assert.match(sidebar, /sidebar-collapse-control grid h-11 w-11/);
  assert.match(css, /\.sidebar-nav-item\s*\{[\s\S]*?min-height:\s*2\.75rem/);
  assert.match(sidebar, /aria-label="Main navigation"/);
});

test('collapsed labels have pointer and keyboard tooltips without changing navigation links', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(sidebar, /onPointerEnter=\{\(event\) => onShowTooltip\?\.\(item\.label, event\.currentTarget\)\}/);
  assert.match(sidebar, /onFocus=\{\(event\) => onShowTooltip\?\.\(item\.label, event\.currentTarget\)\}/);
  assert.match(sidebar, /onKeyDown=\{\(event\) => \{[\s\S]*?event\.key === 'Escape'[\s\S]*?\}\}/);
  assert.match(sidebar, /createPortal\([\s\S]*?className="sidebar-tooltip"[\s\S]*?document\.body/);
  assert.match(css, /\.sidebar-tooltip\s*\{[\s\S]*?position:\s*fixed/);
  assert.match(css, /pointer-events:\s*none/);
  assert.match(sidebar, /<Link[\s\S]*?to=\{item\.to\}/);
});

test('sidebar remains scrollable, print-hidden, reduced-motion aware, and below maintenance layers', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  const globalCss = await readFile(new URL('../src/styles/index.css', import.meta.url), 'utf8');
  const maintenanceCss = await readFile(new URL('../src/pages/MaintenancePage.css', import.meta.url), 'utf8');
  assert.match(sidebar, /overflow-y-auto/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(globalCss, /\.app-sidebar\s*\{\s*display:\s*none\s*!important/);
  assert.match(sidebar, /relative z-40/);
  assert.match(sidebar, /z-\[60\]/);
  assert.match(maintenanceCss, /z-index:\s*200/);
  assert.match(maintenanceCss, /z-index:\s*210/);
});

test('existing mobile drawer close, escape, scroll restoration, and link-close behavior remain', async () => {
  const layout = await readFile(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  assert.match(layout, /event\.key === 'Escape'[\s\S]*?setMobileOpen\(false\)/);
  assert.match(layout, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(layout, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(layout, /mobileWasOpen\.current && isMobile[\s\S]*?mobile-navigation-toggle[\s\S]*?\.focus\(\)/);
  assert.match(sidebar, /onNavigate=\{isMobile \? \(\) => onCloseMobile\(false\) : undefined\}/);
  assert.match(sidebar, /aria-label="Close navigation"/);
});

test('mobile drawer exposes modal semantics only while open and contains keyboard focus', async () => {
  const layout = await readFile(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  assert.match(sidebar, /aria-modal=\{isMobile && mobileOpen \? true : undefined\}/);
  assert.match(sidebar, /role=\{isMobile && mobileOpen \? 'dialog' : undefined\}/);
  assert.match(sidebar, /aria-label=\{isMobile && mobileOpen \? 'Main navigation' : undefined\}/);
  assert.match(layout, /mobile-navigation-close[\s\S]*?\.focus\(\)/);
  assert.match(layout, /event\.key !== 'Tab'/);
  assert.match(layout, /event\.shiftKey[\s\S]*?last\.focus\(\)/);
  assert.match(layout, /!event\.shiftKey[\s\S]*?first\.focus\(\)/);
  assert.match(layout, /querySelectorAll<HTMLElement>/);
  assert.match(layout, /addEventListener\('focusin'/);
  assert.match(layout, /removeEventListener\('focusin'/);
});

test('drawer cleanup, responsive close, scroll restoration, and the existing 640px boundary remain', async () => {
  const layout = await readFile(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const headerCss = await readFile(new URL('../src/components/Header.css', import.meta.url), 'utf8');
  const sidebarCss = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(layout, /matchMedia\('\(max-width: 639px\)'\)/);
  assert.match(layout, /if \(!mediaQuery\.matches\) setMobileOpen\(false\)/);
  assert.match(layout, /const previousOverflow = document\.body\.style\.overflow/);
  assert.match(layout, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(layout, /tabIndex=\{-1\}/);
  assert.match(sidebar, /w-\[min\(18rem,calc\(100vw-3rem\)\)\]/);
  assert.match(headerCss, /@media \(max-width: 639px\)/);
  assert.match(headerCss, /@media \(min-width: 640px\) and \(max-width: 1023px\)/);
  assert.match(sidebarCss, /height: 100vh;\s*height: 100dvh;/);
});

test('collapsed tooltips stay within the viewport and dismiss after resize or target removal', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(sidebar, /const tooltipWidth = Math\.min\(256, Math\.max\(0, window\.innerWidth - 32\)\)/);
  assert.match(sidebar, /Math\.max\(8, rect\.left - tooltipWidth - 8\)/);
  assert.match(sidebar, /window\.addEventListener\('resize', dismissTooltip\)/);
  assert.match(sidebar, /window\.removeEventListener\('resize', dismissTooltip\)/);
  assert.match(sidebar, /tooltip\?\.target\.isConnected/);
  assert.match(css, /z-index:\s*45/);
  assert.match(css, /pointer-events:\s*none/);
});

test('sidebar keeps native link/button semantics and visible focus treatment', async () => {
  const sidebar = await readFile(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  assert.match(sidebar, /<Link[\s\S]*?to=\{item\.to\}/);
  assert.match(sidebar, /<button[\s\S]*?aria-label=\{open \? 'Collapse sidebar' : 'Expand sidebar'\}/);
  assert.match(sidebar, /aria-expanded=\{open\}/);
  assert.match(css, /\.sidebar-nav-item:focus-visible/);
  assert.match(css, /outline:\s*var\(--focus-ring-width\) solid var\(--color-focus-ring\)/);
});

test('sidebar styling uses existing semantic tokens and no extra navigation dependencies', async () => {
  const css = await readFile(new URL('../src/components/Sidebar.css', import.meta.url), 'utf8');
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(css, /var\(--color-surface\)/);
  assert.match(css, /var\(--color-primary-soft\)/);
  assert.match(css, /var\(--color-border\)/);
  assert.match(css, /transition-duration:\s*var\(--motion-standard\)/);
  assert.equal(packageJson.dependencies['@floating-ui/react'], undefined);
  assert.equal(packageJson.dependencies['react-tooltip'], undefined);
});
