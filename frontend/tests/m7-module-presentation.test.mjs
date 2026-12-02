import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

const [reports, reportsCss, companiesCss, employeesCss, attendance, attendanceCss, salaries, salariesCss, routes] = await Promise.all([
  read('../src/pages/ReportsPage.tsx'),
  read('../src/styles/ReportsPage.css'),
  read('../src/pages/CompaniesPage.css'),
  read('../src/pages/EmployeesPage.css'),
  read('../src/pages/AttendancePage.tsx'),
  read('../src/styles/AttendancePage.css'),
  read('../src/pages/SalariesPage.tsx'),
  read('../src/styles/SalariesPage.css'),
  read('../src/App.tsx'),
]);

test('M7 reports retain access, report data paths, exports, and financial limitation copy', () => {
  assert.match(routes, /permission="reports:view"[\s\S]*?<ReportsPage \/>/);
  assert.match(reports, /\(user\?\.role === 'superadmin' \|\| user\?\.role === 'admin'\) && hasPermission\(user, 'finance:view'\)/);
  assert.match(reports, /Company-level salary and other expenses are not recorded, so this trend is not calculated\./);
  assert.match(reports, /Company-level operating profit is not shown\./);
  assert.match(reports, /Salary expenses include entries marked paid within the selected period\./);
  assert.match(reports, /\/reports\/export\/sales-by-company/);
  assert.match(reportsCss, /@media screen\s*\{[\s\S]*?\.reports-table \.table-num[\s\S]*?text-align:\s*right/);
});

test('M7 administration presentation keeps shared focus and numeric table styling', () => {
  for (const [module, css] of [['companies', companiesCss], ['employees', employeesCss]]) {
    assert.match(css, /var\(--color-focus-ring\)/, `${module} focus treatment`);
    assert.match(css, /font-variant-numeric:\s*tabular-nums/, `${module} numeric hierarchy`);
  }
});

test('M7 attendance retains existing statuses, unsaved-draft confirmation, and bulk save', () => {
  for (const status of ['FULL_DAY', 'HALF_DAY', 'GARMENT_DAY', 'ABSENT']) assert.ok(attendance.includes(status));
  assert.match(attendance, /await api\.put\('\/attendance\/bulk'/);
  assert.match(attendance, /Discard unsaved attendance changes and switch months\?/);
  assert.match(attendance, /disabled=\{loading \|\| saving \|\| changesCount === 0\}/);
  assert.match(attendanceCss, /\.attendance-scroll:focus-within/);
  assert.match(attendanceCss, /prefers-reduced-motion:\s*reduce/);
});

test('M7 salaries retain cents calculation, paid lock, statuses and guarded mutations', () => {
  assert.match(salaries, /fullDays \* moneyCents\(draft\.fullDayRate\)/);
  assert.match(salaries, /halfDays \* moneyCents\(draft\.halfDayRate\)/);
  assert.match(salaries, /garmentDays \* moneyCents\(draft\.garmentDayRate\)/);
  for (const status of ['unpaid', 'paid', 'cancelled', 'not_saved']) assert.ok(salaries.includes(status));
  assert.match(salaries, /Paid salaries cannot be edited\./);
  assert.match(salaries, /if \(confirmation && !window\.confirm\(confirmation\)\)/);
  assert.match(salaries, /\/salaries\/\$\{item\.salary\.id\}\/status/);
  assert.match(salariesCss, /\.salary-table-scroll:focus-within/);
  assert.match(salariesCss, /font-variant-numeric:\s*tabular-nums/);
});
