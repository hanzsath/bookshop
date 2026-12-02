import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('shell modernization keeps the existing route and permission architecture', async () => {
  const [app, sidebar, nav] = await Promise.all([
    read('../src/App.tsx'), read('../src/components/Sidebar.tsx'), read('../src/components/sidebar-navigation.ts'),
  ]);
  assert.match(app, /<ViewerRouteBoundary>[\s\S]*?<Layout \/>/);
  assert.match(sidebar, /filterSidebarItemsForRole\(items, user\?\.role\)/);
  assert.match(sidebar, /hasPermission\(user, item\.permission\)/);
  assert.match(sidebar, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(sidebar, /aria-expanded=\{open\}/);
  assert.match(nav, /export function filterSidebarItemsForRole/);
});

test('shell uses M1 motion tokens and respects reduced-motion preferences', async () => {
  const [sidebar, sidebarCss, header, headerCss, motion] = await Promise.all([
    read('../src/components/Sidebar.tsx'), read('../src/components/Sidebar.css'),
    read('../src/components/Header.tsx'), read('../src/components/Header.css'),
    read('../src/styles/animations.css'),
  ]);
  assert.match(sidebarCss, /transition-duration:\s*var\(--motion-standard\)/);
  assert.match(sidebarCss, /transition-timing-function:\s*cubic-bezier\(0\.2, 0\.8, 0\.2, 1\)/);
  assert.doesNotMatch(sidebar, /motion-fade-in|sidebar-content-in/);
  assert.match(header, /header-company-dropdown motion-slide-in/);
  assert.match(header, /header-account-dropdown motion-slide-in/);
  assert.match(headerCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(motion, /\.motion-slide-in/);
  assert.match(motion, /prefers-reduced-motion:\s*reduce/);
});

test('header preserves current company, invoice search, alert link and account actions', async () => {
  const [header, search, layout] = await Promise.all([
    read('../src/components/Header.tsx'), read('../src/components/GlobalSearch.tsx'), read('../src/components/Layout.tsx'),
  ]);
  assert.match(header, /const \{ companies, active, setActive \} = useCompany\(\)/);
  assert.match(header, /setActive\(id\)/);
  assert.match(header, /<GlobalSearch \/>/);
  assert.match(header, /to="\/alerts"/);
  assert.match(header, /onClick=\{handleLogout\}/);
  assert.match(header, /aria-expanded=\{companyMenuOpen\}/);
  assert.match(search, /Ctrl K/);
  assert.match(search, /params\.set\('companyId', active\.id\)/);
  assert.match(search, /navigate\(`\/sales\/\$\{hit\.id\}`\)/);
  assert.match(layout, /<MaintenanceBanner \/>/);
  assert.match(layout, /<RouteContent routeKey=\{pathname\}>/);
});
