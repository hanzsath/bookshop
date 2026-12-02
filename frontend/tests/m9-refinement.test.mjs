import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('New Sale bill quantity controls retain a visible semantic keyboard focus ring', async () => {
  const page = await read('../src/pages/NewSalePage.tsx');
  const css = await read('../src/pages/NewSalePage.css');

  assert.match(page, /aria-label=\{`Quantity for \$\{item\.nameSi \|\| item\.sku\}`\}/);
  assert.match(css, /\.sale-bill-line input:focus-visible\s*\{[^}]*outline:\s*var\(--focus-ring-width\) solid var\(--color-focus-ring\)/);
  assert.match(css, /\.sale-bill-line input:focus-visible\s*\{[^}]*box-shadow:\s*var\(--shadow-focus\)/);
});

test('cashier student and barcode keyboard workflows remain present', async () => {
  const page = await read('../src/pages/NewSalePage.tsx');
  assert.match(page, /student-barcode/);
  assert.match(page, /student-search/);
  assert.match(page, /setQty\(item\.id, quantity \+ 1\)/);
});

test('existing permission guards and protected confirmation paths remain in place', async () => {
  const app = await read('../src/App.tsx');
  const sales = await read('../src/pages/SalesPage.tsx');
  const stock = await read('../src/pages/StockPage.tsx');
  const salaries = await read('../src/pages/SalariesPage.tsx');

  assert.match(app, /path="\/users"[\s\S]*?<PermissionOnly permission="users:manage">/);
  assert.match(app, /path="\/permissions"[\s\S]*?<AdminOnly>/);
  assert.match(sales, /if \(!voidTarget \|\| voiding\) return/);
  assert.match(sales, /voiding \|\| !voidReason\.trim\(\)/);
  assert.match(stock, /!adjust\.confirmedDestructiveChange/);
  assert.match(salaries, /confirmation && !window\.confirm\(confirmation\)/);
});

test('page entry, chart reveal, cashier tile, table row and financial total animations are absent', async () => {
  const dashboard = await read('../src/pages/DashboardPage.css');
  const reports = await read('../src/styles/ReportsPage.css');
  const attendance = await read('../src/styles/AttendancePage.css');
  const salaries = await read('../src/styles/SalariesPage.css');
  const exportsCss = await read('../src/styles/ExportsPage.css');
  const shared = await read('../src/styles/index.css');
  const invoices = await read('../src/pages/OtherInvoicesPages.css');
  const login = await read('../src/pages/LoginPage.css');

  assert.doesNotMatch(dashboard, /dashboard-(?:card|bar|line)-in|animation-delay/);
  assert.doesNotMatch(reports, /reports-(?:enter|content-in|card-in)|report-bar-in/);
  assert.doesNotMatch(attendance, /attendance-page-in/);
  assert.doesNotMatch(salaries, /salary-page-in/);
  assert.doesNotMatch(exportsCss, /exports-enter/);
  assert.doesNotMatch(shared, /sale-(?:card|line)-in/);
  assert.doesNotMatch(invoices, /other-invoice-(?:row-enter|total-update)/);
  assert.match(invoices, /other-invoice-item-added/);
  assert.doesNotMatch(login, /login-(?:content-in|form-in|book-rise|float)/);
  assert.match(login, /login-(?:error-in|spin)/);
});

test('global reduced-motion support and established maintenance illustration remain intact', async () => {
  const motion = await read('../src/styles/animations.css');
  const maintenance = await read('../src/pages/MaintenancePage.css');
  const maintenancePage = await read('../src/pages/MaintenancePage.tsx');

  assert.match(motion, /prefers-reduced-motion:\s*reduce/);
  assert.match(maintenance, /prefers-reduced-motion:\s*reduce/);
  assert.match(maintenance, /maintenance-page-enter/);
  assert.match(maintenance, /maintenance-orbit-breathe/);
  assert.match(maintenancePage, /Asia\/Colombo/);
});

test('calculator control transitions only the properties used for its interaction feedback', async () => {
  const calculator = await read('../src/components/Calculator.tsx');
  assert.match(calculator, /transition-\[color,background-color,border-color,box-shadow\] duration-150/);
  assert.doesNotMatch(calculator, /transition-all/);
});
