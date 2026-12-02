import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { formatDashboardAxisLabel, formatDashboardTooltipDate } from '../src/components/dashboard-formatters.ts';

test('dashboard renders separate operational and superadmin experiences', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /user\?\.role === 'superadmin' \? <SuperadminDashboard \/> : <OperationalDashboard \/>/);
  assert.match(page, /\/dashboard\/operational\?/);
  assert.match(page, /\/dashboard\/command-center\?/);
  assert.match(page, /selectedUserId \? \{ dailyUserId: selectedUserId \}/);
});

test('Last 3 Months is the fresh Dashboard default and preserves explicit filter selection on refresh', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  const components = await readFile(new URL('../src/components/DashboardAnalytics.tsx', import.meta.url), 'utf8');
  assert.match(page, /useState<PeriodState>\(\(\) => \(\{ range: 'last_3_months'/);
  assert.match(page, /new URLSearchParams\(\{ range: period\.range/);
  assert.match(page, /refresh=\{\(\) => setRefresh\(\(n\) => n \+ 1\)\}/);
  assert.match(components, /<option value="last_3_months">Last 3 Months<\/option>/);
  assert.match(components, /<option value="today">Today<\/option>/);
  assert.match(components, /<option value="this_week">This Week<\/option>/);
  assert.match(components, /<option value="this_month">This Month<\/option>/);
  assert.match(components, /<option value="custom">Custom Range<\/option>/);
  assert.match(page, /range: 'last_3_months', from: '', to: colomboToday\(\)/);
});

test('three-month daily charts use adaptive labels and leave future dates to the backend cutoff', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  const charts = await readFile(new URL('../src/components/DashboardAnalytics.tsx', import.meta.url), 'utf8');
  assert.match(charts, /labels\.length <= 8[\s\S]*index % Math\.ceil\(labels\.length \/ 7\)/);
  assert.match(page, /dailyTrend/);
  const analytics = await readFile(new URL('../../backend/src/modules/dashboard/analytics.ts', import.meta.url), 'utf8');
  assert.match(analytics, /dailyTrend: completeDailySeries\(daily, period\.from, observed\.to\)/);
  assert.match(analytics, /weeklyTrend: completeWeeklySeries\(weekly, period\.from, observed\.to\)/);
});

test('operational dashboard does not render revenue or invoice monetary values', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  const operational = page.slice(page.indexOf('function OperationalDashboard()'), page.indexOf('function SuperadminDashboard()'));
  assert.doesNotMatch(operational, /revenue|grandTotal|formatCurrency|unitPrice|unitCost/i);
  assert.match(operational, /My sales today/);
  assert.match(operational, /My sales this week/);
  assert.match(operational, /Company sales/);
  assert.match(operational, /uniqueStudentsServed/);
  assert.match(operational, /Recent authorized sales/);
});

test('dashboard filters and charts expose accessible labels and the stylesheet supports mobile and reduced motion', async () => {
  const components = await readFile(new URL('../src/components/DashboardAnalytics.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/DashboardPage.css', import.meta.url), 'utf8');
  assert.match(components, /aria-label="Dashboard date range"/);
  assert.match(components, /role="img"/);
  assert.match(components, /<title>/);
  assert.match(components, /preserveAspectRatio="xMidYMid meet"/);
  assert.match(components, /ResizeObserver/);
  assert.match(css, /@media \(max-width: 850px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /dashboard-chart-grid/);
});

test('dashboard presentation uses shared tokens, readable KPI hints, and minimum-size controls', async () => {
  const css = await readFile(new URL('../src/pages/DashboardPage.css', import.meta.url), 'utf8');
  assert.match(css, /\.dashboard-toolbar[^{]*\{[^}]*var\(--color-border-default\)/s);
  assert.match(css, /\.dashboard-metric[^{]*\{[^}]*var\(--radius-card\)/s);
  assert.match(css, /\.dashboard-metric-hint[^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.doesNotMatch(css.match(/\.dashboard-metric-hint\s*\{[^}]*\}/s)?.[0] ?? '', /text-overflow:\s*ellipsis|white-space:\s*nowrap/);
  assert.match(css, /\.dashboard-filter select, \.dashboard-filter input\s*\{[^}]*min-height:\s*var\(--height-control\)/s);
  assert.match(css, /\.dashboard-refresh\s*\{[^}]*min-height:\s*var\(--height-control\)/s);
});

test('dashboard chart and date filter regions have accessible names and comparisons describe their scale', async () => {
  const components = await readFile(new URL('../src/components/DashboardAnalytics.tsx', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/DashboardPage.css', import.meta.url), 'utf8');
  assert.match(components, /role="group" aria-label="Dashboard date range"/);
  assert.match(components, /role="group" aria-label=\{`\$\{title\} chart`\}/);
  assert.match(page, /Bars compare completed sales counts; revenue values are shown directly\./);
  assert.match(css, /\.dashboard-chart-grid\s*\{[^}]*var\(--color-border-default\)/s);
  assert.match(css, /\.dashboard-chart-y-label,[\s\S]*?font-size: 12px/);
  assert.match(css, /font-family: Inter, "Noto Sans Sinhala", system-ui, sans-serif/);
});

test('dashboard chart dates are compact on axes and exact in tooltips using Colombo dates', () => {
  assert.equal(formatDashboardAxisLabel('03:00', ['00:00', '03:00']), '03:00');
  assert.match(formatDashboardAxisLabel('2026-11-24', ['2026-11-01', '2026-11-24']), /24 Nov/);
  assert.match(formatDashboardAxisLabel('2025-12-30', ['2025-12-30', '2026-01-02']), /25/);
  assert.match(formatDashboardTooltipDate('2026-11-24'), /2026/);
});

test('dashboard presentation preserves global Superadmin and financial response boundaries', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /title="Command Center"/);
  assert.match(page, /Global · all companies/);
  assert.match(page, /Completed revenue/);
  assert.match(page, /My sales today/);
  assert.match(page, /formatDashboardTooltipDate/);
});

test('header gives full profile names room and retains active company and search behavior', async () => {
  const header = await readFile(new URL('../src/components/Header.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/components/Header.css', import.meta.url), 'utf8');
  const search = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(header, /header-account-name[^>]*>[\s\S]*?\{displayName\}/);
  assert.match(header, /title=\{displayName\}/);
  assert.match(header, /\{role\}/);
  assert.match(header, /function selectCompany\(id: string\)[\s\S]*?setActive\(id\)/);
  assert.match(header, /onClick=\{\(\) => selectCompany\(company\.id\)\}/);
  assert.match(header, /<GlobalSearch \/>/);
  assert.match(css, /header-account-name/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(search, /Ctrl K/);
  assert.match(search, /navigate\(`\/sales\/\$\{hit\.id\}`\)/);
});
