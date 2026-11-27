import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [page, css, routes, sidebar, companyPermissions, companyRoutes] = await Promise.all([
  read('../src/pages/CompaniesPage.tsx'),
  read('../src/pages/CompaniesPage.css'),
  read('../src/App.tsx'),
  read('../src/components/Sidebar.tsx'),
  read('../../backend/src/lib/company-permissions.ts'),
  read('../../backend/src/modules/companies/routes.ts'),
]);

test('Companies remains lazy-loaded at its existing authenticated route', () => {
  assert.match(routes, /const CompaniesPage = lazy\(\(\) => import\('\.\/pages\/CompaniesPage'\)\)/);
  assert.match(routes, /<Route path="\/companies" element={<CompaniesPage \/>} \/>/);
  assert.match(page, /api\.get<Company\[]>\('\/companies'\)/);
});

test('directory retains company name, code, student count, packing charge, status and action columns', () => {
  for (const field of ['Company', 'Code', 'Students', 'Packing', 'Status', 'Actions']) {
    assert.ok(page.includes(`<th${field === 'Actions' ? ' className="text-right"' : field === 'Students' || field === 'Packing' ? ' className="table-num"' : ''}>${field}</th>`), `Expected ${field} column`);
  }
  assert.match(page, /company\.name/);
  assert.match(page, /company\.code/);
  assert.match(page, /company\._count\?\.students/);
  assert.match(page, /company\.isActive/);
});

test('company search and active filtering preserve their current client-side matching', () => {
  assert.match(page, /company\.code\.toLowerCase\(\)\.includes\(needle\)/);
  assert.match(page, /company\.name\.toLowerCase\(\)\.includes\(needle\)/);
  assert.match(page, /const matchesStatus = showInactive \|\| company\.isActive/);
  assert.match(page, /aria-label="Search companies"/);
  assert.match(page, /checked=\{showInactive\}/);
  assert.match(page, /aria-label="Loading companies"/);
  assert.match(page, /Couldn't load companies/);
  assert.match(page, /Try again/);
  assert.match(page, /No matching companies/);
});

test('create fields, validation, request payload and context reload remain unchanged', () => {
  for (const field of ['company-code', 'company-name', 'company-packing-enabled', 'company-packing-amount']) {
    assert.ok(page.includes(`id="${field}"`), `Expected existing field ${field}`);
  }
  assert.match(page, /code: code\.trim\(\)\.toUpperCase\(\)/);
  assert.match(page, /name: name\.trim\(\)/);
  assert.match(page, /packingChargeEnabled,[\s\S]*packingCharge: packingAmount/);
  assert.match(page, /await api\.post\('\/companies'/);
  assert.match(page, /await reload\(\)/);
  assert.equal((page.match(/await reload\(\)/g) ?? []).length, 4);
  assert.match(page, /type="submit"/);
});

test('edit, activation and deletion retain existing endpoints, payloads and confirmation controls', () => {
  assert.match(page, /await api\.patch\(`\/companies\/\$\{editing\.id\}`/);
  assert.match(page, /code: trimmedCode,[\s\S]*name: trimmedName/);
  assert.match(page, /await api\.patch\(`\/companies\/\$\{company\.id\}`,[\s\S]*isActive: !company\.isActive/);
  assert.match(page, /await api\.del\(`\/companies\/\$\{confirmDelete\.id\}`\)/);
  assert.match(page, /title="Delete company\?"/);
  assert.match(page, /onClick=\{\(\) => void doDelete\(\)\}/);
});

test('export visibility, date validation and existing report request remain unchanged', () => {
  assert.match(page, /hasPermission\(user, 'companies:edit'\)/);
  assert.match(page, /if \(!exportFrom \|\| !exportTo\)/);
  assert.match(page, /if \(exportFrom > exportTo\)/);
  assert.match(page, /\/api\/reports\/export\/company\/\$\{exportTarget\.id\}\?from=\$\{exportFrom\}&to=\$\{exportTo\}/);
  assert.match(page, /api\.get<Company\[]>\('\/companies'\)/);
});

test('presentation adds only locally scoped classes and preserves explicit action button types', () => {
  assert.match(page, /className="companies-page space-y-6"/);
  assert.match(page, /import '\.\/CompaniesPage\.css'/);
  assert.match(page, /className="companies-table table-base min-w-\[760px\]"/);
  assert.match(page, /className="company-name text-sm font-medium text-slate-900"/);
  assert.match(page, /className="companies-actions flex flex-wrap/);
  assert.match(page, /<button\s+type="button"/);
  assert.match(page, /<button\s+type="submit"/);
});

test('company names and identifiers wrap; compact actions meet the existing control token', () => {
  assert.match(css, /^\.companies-page,/);
  assert.match(css, /\.companies-page \.company-name\s*\{[^}]*white-space:\s*normal/);
  assert.match(css, /\.companies-page \.company-code-cell,[\s\S]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.companies-page \.companies-create-submit,[\s\S]*min-height:\s*var\(--height-control\)/);
  assert.match(css, /\.companies-page \.companies-actions > button\[aria-label\^="Export "\],[\s\S]*min-width:\s*var\(--height-control\)/);
  assert.doesNotMatch(css, /overflow-x:\s*hidden/);
});

test('existing backend company authorization and Sidebar role filtering are referenced but not changed', () => {
  assert.match(sidebar, /filterSidebarItemsForRole\(items, user\?\.role\)/);
  assert.match(companyPermissions, /hasCompanyPermission/);
  assert.match(companyRoutes, /router\.use\(authenticate\)/);
  assert.match(companyRoutes, /hasCompanyPermission\(\{[\s\S]*permission: 'students:view'/);
  assert.match(companyRoutes, /where\.userAccess = \{[\s\S]*userId: req\.user!\.id/);
  assert.match(companyRoutes, /router\.post\('\/', authorize\('companies:edit'\)/);
  assert.match(companyRoutes, /router\.patch\('\/:id', authorize\('companies:edit'\)/);
  assert.match(companyRoutes, /router\.delete\('\/:id', authorize\('companies:edit'\)/);
});
