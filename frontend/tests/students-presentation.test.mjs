import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [list, create, detail, css, routes] = await Promise.all([
  read('../src/pages/StudentsPage.tsx'),
  read('../src/pages/StudentCreatePage.tsx'),
  read('../src/pages/StudentDetailPage.tsx'),
  read('../src/pages/StudentsPages.css'),
  read('../src/App.tsx'),
]);

test('Students routes and creation permission guard remain unchanged', () => {
  assert.match(routes, /<Route path="\/students" element={<StudentsPage \/>} \/>/);
  assert.match(routes, /<Route path="\/students\/new" element={<CompanyPermissionOnly permission="students:edit"><StudentCreatePage \/><\/CompanyPermissionOnly>} \/>/);
  assert.match(routes, /<Route path="\/students\/:id" element={<StudentDetailPage \/>} \/>/);
  assert.match(list, /active\.permissions\?\.includes\('students:edit'\)/);
});

test('student search retains URL query, number/barcode/name semantics and debounced company-scoped request', () => {
  assert.match(list, /searchParams\.get\('q'\)/);
  assert.match(list, /Search by student number, barcode or name/);
  assert.match(list, /const timer = window\.setTimeout\(async \(\) =>/);
  assert.match(list, /}, 250\)/);
  assert.match(list, /companyId: active\.id,[\s\S]*limit: String\(pageSize\),[\s\S]*offset: String\(offset\)/);
  assert.match(list, /controller\.abort\(\)/);
});

test('student identifiers remain strings and existing pagination remains intact', () => {
  assert.match(list, /studentNumber: string/);
  assert.match(list, /barcode: string \| null/);
  assert.match(list, /const PAGE_SIZE_OPTIONS = \[20, 50, 100\]/);
  assert.match(list, /const DEFAULT_PAGE_SIZE = 50/);
  assert.match(list, /setPageSize\(Number\(event\.target\.value\)\)/);
});

test('list uses local horizontal scrolling, stable identifier table sizing, and a reachable clear control', () => {
  assert.match(list, /<div className="overflow-x-auto">\s*<table className="table-base students-list-table">/);
  assert.match(css, /\.students-page \.students-list-table\s*\{\s*min-width:\s*32rem/);
  assert.match(list, /className="form-input pl-9 pr-12"/);
  assert.match(css, /button\[aria-label="Clear search"\][\s\S]*?min-width:\s*var\(--height-control\)[\s\S]*?min-height:\s*var\(--height-control\)/);
  assert.match(css, /\.students-page \.students-list-table td:last-child \.btn\s*\{\s*min-height:\s*var\(--height-control\)/);
});

test('create form fields, text identifier inputs, required validation, endpoint, and payload remain unchanged', () => {
  for (const field of ['student-number', 'student-barcode', 'student-name', 'student-phone', 'student-email', 'student-address', 'student-notes']) {
    assert.ok(create.includes(`id="${field}"`), `Expected existing field ${field}`);
  }
  assert.match(create, /if \(!form\.studentNumber\.trim\(\) \|\| !form\.barcode\.trim\(\)\)/);
  assert.match(create, /await api\.post\('\/students',\s*\{[\s\S]*companyId: active\.id,[\s\S]*studentNumber: form\.studentNumber\.trim\(\),[\s\S]*barcode: form\.barcode\.trim\(\)/);
  assert.match(create, /<button\s+type="submit"/);
  assert.match(create, /<button\s+type="button"[\s\S]*Cancel/);
});

test('details preserve existing student fields, sales history values, order, and invoice navigation', () => {
  for (const value of ['student.studentNumber', 'student.barcode', 'student.fullName', 'student.phone', 'student.email', 'student.company.name', 'student.address', 'student.notes']) {
    assert.ok(detail.includes(value), `Expected existing detail ${value}`);
  }
  assert.match(detail, /student\.sales\.map\(\(sale\) =>/);
  assert.match(detail, /sale\.items\.reduce\(\(sum, item\) => sum \+ item\.quantity, 0\)/);
  assert.match(detail, /money\(sale\.subtotal\)/);
  assert.match(detail, /money\(sale\.packingCharge\)/);
  assert.match(detail, /money\(sale\.grandTotal\)/);
  assert.match(detail, /to=\{`\/sales\/\$\{sale\.id\}`\}/);
});

test('long detail values wrap while bill history retains local horizontal scrolling and its columns', () => {
  assert.match(detail, /student-detail-fields grid/);
  assert.match(detail, /student-sales-history-table/);
  assert.match(css, /\.student-detail-fields > div\s*\{\s*min-width:\s*0/);
  assert.match(css, /\.student-detail-fields p\s*\{\s*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.student-detail-page \.student-sales-history-table\s*\{\s*min-width:\s*68rem/);
  assert.match(css, /\.student-detail-page \.overflow-x-auto\s*\{/);
});

test('Students styles remain scoped, use existing control tokens, and respect reduced motion', () => {
  assert.match(css, /\.students-page \.form-input/);
  assert.match(css, /\.student-create-page \.form-input/);
  assert.match(css, /\.student-detail-page \.form-input/);
  assert.match(css, /var\(--height-control\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  assert.doesNotMatch(css, /@media\s*\(max-width:\s*\d+px\)[^{]*\{[^}]*display:\s*none/s);
});
