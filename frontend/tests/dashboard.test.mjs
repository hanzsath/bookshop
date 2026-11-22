import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('dashboard renders separate operational and superadmin experiences', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /user\?\.role === 'superadmin' \? <SuperadminDashboard \/> : <OperationalDashboard \/>/);
  assert.match(page, /\/dashboard\/operational\?/);
  assert.match(page, /\/dashboard\/command-center\?/);
  assert.match(page, /selectedUserId \? \{ dailyUserId: selectedUserId \}/);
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
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
