import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const layout = await read('../src/components/Layout.tsx');
const layoutCss = await read('../src/components/Layout.css');
const pageHeader = await read('../src/components/ui/PageHeader.tsx');
const pageHeaderCss = await read('../src/components/ui/PageHeader.css');
const app = await read('../src/App.tsx');
const routeContent = await read('../src/components/RouteContent.tsx');
const routeLoadingCss = await read('../src/components/RouteContent.css');
const dashboard = await read('../src/pages/DashboardPage.tsx');
const bill = await read('../src/pages/BillPage.tsx');
const globalCss = await read('../src/styles/index.css');
const maintenanceCss = await read('../src/pages/MaintenancePage.css');
const bannerCss = await read('../src/components/MaintenanceBanner.css');

test('Layout preserves the protected shell, provider order, outlet, and one workspace main landmark', () => {
  assert.match(app, /<AuthProvider>[\s\S]*?<ToastProvider>[\s\S]*?<MaintenanceBoundary>[\s\S]*?<Routes>/);
  assert.match(app, /<Protected>[\s\S]*?<Layout \/>/);
  assert.match(layout, /<Sidebar[\s\S]*?<Header[\s\S]*?<MaintenanceBanner \/>[\s\S]*?<main ref=\{mainRef\}/);
  assert.match(layout, /<RouteContent routeKey=\{pathname\}>[\s\S]*?<Outlet \/>[\s\S]*?<\/RouteContent>/);
  assert.equal((layout.match(/<main\b/g) ?? []).length, 1);
});

test('workspace retains the 1600px cap, approved gutters, and min-size scroll ownership', () => {
  assert.match(layout, /app-shell flex h-dvh overflow-hidden/);
  assert.match(layout, /app-workspace flex min-h-0 min-w-0 flex-1 flex-col/);
  assert.match(layout, /app-main min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:py-6 lg:px-6 max-\[374px\]:px-3/);
  assert.match(layout, /className="app-main-content"/);
  assert.match(layoutCss, /max-width:\s*1600px/);
  assert.match(layoutCss, /min-width:\s*0/);
  assert.match(layoutCss, /margin-inline:\s*auto/);
  assert.match(globalCss, /\.app-main :where\(\.overflow-x-auto\)[\s\S]*?overscroll-behavior-x:\s*contain/);
  assert.match(globalCss, /\.app-main\s*\{[\s\S]*?overscroll-behavior-y:\s*contain/);
});

test('shared PageHeader constrains long titles and aligns existing actions without changing content', () => {
  assert.match(pageHeader, /<h1 className="page-title page-header-title">\{title\}<\/h1>/);
  assert.match(pageHeader, /page-header-subtitle mt-1 text-sm/);
  assert.match(pageHeader, /page-header-actions[\s\S]*?\{actions\}/);
  assert.match(pageHeaderCss, /flex:\s*1 1 16rem/);
  assert.match(pageHeaderCss, /overflow-wrap:\s*anywhere/);
  assert.match(pageHeaderCss, /justify-content:\s*flex-start/);
  assert.match(pageHeaderCss, /var\(--color-text-secondary\)/);
});

test('page content uses the existing single main landmark on Dashboard and bill routes', () => {
  assert.equal((dashboard.match(/<main\b/g) ?? []).length, 0);
  assert.equal((bill.match(/<main\b/g) ?? []).length, 0);
  assert.match(dashboard, /<div className="dashboard-page">/);
  assert.match(bill, /<div className="bill-page mx-auto max-w-6xl/);
  assert.match(layout, /<main ref=\{mainRef\}/);
});

test('route loading, errors, retry, and lazy boundaries remain unchanged', () => {
  assert.match(app, /const DashboardPage = lazy\(\(\) => import\(/);
  assert.match(app, /<Route path="\/sales\/new"/);
  assert.doesNotMatch(app, /<Route\s+path="\*"/);
  assert.match(routeContent, /<Suspense fallback=\{<RouteLoadingFallback \/>\}>/);
  assert.match(routeContent, /<RouteErrorBoundary key=\{routeKey\}/);
  assert.match(routeContent, /role="alert"/);
  assert.match(routeContent, /Reload application/);
  assert.match(routeLoadingCss, /prefers-reduced-motion:\s*reduce/);
});

test('maintenance placement, protected layers, banner print exclusion, and existing print expansion remain', () => {
  assert.match(layout, /<Header[\s\S]*?<\/div>\s*<MaintenanceBanner \/>\s*<main/);
  assert.match(maintenanceCss, /z-index:\s*200/);
  assert.match(maintenanceCss, /z-index:\s*210/);
  assert.match(bannerCss, /@media print[\s\S]*?display:\s*none/);
  assert.match(globalCss, /\.app-sidebar\s*\{\s*display:\s*none !important/);
  assert.match(globalCss, /\.no-print\s*\{\s*display:\s*none !important/);
  assert.match(globalCss, /\.app-shell,[\s\S]*?overflow:\s*visible !important/);
});

test('layout changes add no routes, dependencies, API access, or business markup behavior', async () => {
  const packageJson = JSON.parse(await read('../package.json'));
  assert.equal(packageJson.dependencies['@headlessui/react'], undefined);
  assert.equal(packageJson.dependencies['@floating-ui/react'], undefined);
  assert.doesNotMatch(layout, /fetch\(|api\./);
  assert.doesNotMatch(app, /<Route\s+path="\*"/);
});
