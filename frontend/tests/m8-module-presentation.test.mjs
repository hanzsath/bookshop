import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

const [routes, invoiceCreate, settings, users, permissions, alerts, alertsCss, audit, auditCss, exports, exportsCss, summary, login, loginCss, maintenance] = await Promise.all([
  read('../src/App.tsx'),
  read('../src/pages/OtherInvoiceCreatePage.tsx'),
  read('../src/pages/SettingsPage.tsx'),
  read('../src/pages/UsersPage.tsx'),
  read('../src/pages/PermissionsPage.tsx'),
  read('../src/pages/AlertsPage.tsx'),
  read('../src/pages/AlertsPage.css'),
  read('../src/pages/AuditPage.tsx'),
  read('../src/pages/AuditPage.css'),
  read('../src/pages/ExportsPage.tsx'),
  read('../src/styles/ExportsPage.css'),
  read('../src/pages/ItemSalesSummaryPage.tsx'),
  read('../src/pages/LoginPage.tsx'),
  read('../src/pages/LoginPage.css'),
  read('../src/pages/MaintenancePage.tsx'),
]);

test('M8 Other Invoice preserves exact financial source and structured bank fields only', () => {
  assert.match(invoiceCreate, /grandTotalCents = subtotalCents - discountAmountCents \+ safePackingCents/);
  for (const field of ['bankName', 'bankAccountHolderName', 'bankAccountNumber', 'bankBranch']) {
    assert.ok(invoiceCreate.includes(field), `Expected structured field ${field}`);
  }
  assert.doesNotMatch(invoiceCreate, /accountDetails|Account details/);
  assert.match(invoiceCreate, /await api\.post<OtherInvoiceCreated>\('\/other-invoices', payload\)/);
  assert.match(routes, /permission="other-invoices:view"[\s\S]*?<OtherInvoicesPage \/>/);
  assert.match(routes, /permission="other-invoices:create"[\s\S]*?<OtherInvoiceCreatePage \/>/);
});

test('M8 users, permissions and settings retain their existing restrictions and configuration keys', () => {
  assert.match(routes, /permission="users:manage"[\s\S]*?<UsersPage \/>/);
  assert.match(routes, /<AdminOnly>[\s\S]*?<PermissionsPage \/>/);
  assert.match(users, /type RoleName = 'superadmin' \| 'admin' \| 'user' \| 'viewer'/);
  assert.match(permissions, /permission\.isProtected/);
  for (const field of ['bankName', 'bankAccountHolderName', 'bankAccountNumber', 'bankBranch']) {
    assert.ok(settings.includes(field), `Expected existing setting ${field}`);
  }
  assert.doesNotMatch(settings, /accountDetails|Account details/);
});

test('M8 alert, audit and export styling is scoped and leaves established actions intact', () => {
  assert.match(alerts, /low-stock|Low-stock alerts/i);
  assert.match(alerts, /\/stock/);
  assert.match(alertsCss, /var\(--color-focus-ring\)/);
  assert.match(alertsCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(audit, /api\.get<AuditResponse>/);
  assert.match(audit, /setExpanded\(/);
  assert.match(auditCss, /\.audit-page \.overflow-x-auto:focus-within/);
  assert.match(exports, /maxSelectedItems/);
  assert.match(exports, /downloadWorkbook\(/);
  assert.match(exportsCss, /\.hand-over-preview-scroll:focus-visible/);
});

test('M8 item summary keeps Colombo data, admin access and existing export formats', () => {
  assert.match(routes, /path="\/reports\/item-sales-summary"[\s\S]*?<AdminOnly>/);
  assert.match(summary, /timeZone: 'Asia\/Colombo'/);
  assert.match(summary, /\/reports\/item-sales-summary\/export\.\$\{format\}/);
  assert.match(summary, /format: 'xlsx' \| 'pdf'/);
});

test('M8 login contract and Maintenance page remain unchanged with shared focus coverage', async () => {
  assert.match(login, /await login\(/);
  assert.match(login, /autoComplete="username"/);
  assert.match(login, /autoComplete="current-password"/);
  assert.match(loginCss, /\.login-submit:focus-visible/);
  assert.match(maintenance, /timeZone:\s*'Asia\/Colombo'/);
  assert.match(maintenance, /MaintenanceIllustration/);
  assert.match(maintenance, /getCountdownParts/);
});
