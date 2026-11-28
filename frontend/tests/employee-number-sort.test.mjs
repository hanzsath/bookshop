import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { sortEmployeesByNumber } from '../src/lib/employee-sort.ts';

const page = await readFile(new URL('../src/pages/EmployeesPage.tsx', import.meta.url), 'utf8');
const apiRoute = await readFile(new URL('../../backend/src/modules/employees/routes.ts', import.meta.url), 'utf8');

function employee(id, employeeNumber, fullName, isActive = true) {
  return { id, employeeNumber, fullName, isActive };
}

test('employee numbers use natural numeric ordering for 2, 10, and 100', () => {
  const rows = [
    employee('100', '100', 'Employee 100'),
    employee('10', '10', 'Employee 10'),
    employee('2', '2', 'Employee 2'),
  ];

  assert.deepEqual(sortEmployeesByNumber(rows).map((row) => row.employeeNumber), ['2', '10', '100']);
});

test('leading-zero employee numbers sort naturally and remain unchanged', () => {
  const rows = [11, 3, 8, 1, 10, 5, 2, 9, 4, 7, 6]
    .map((number) => employee(String(number), String(number).padStart(2, '0'), `Employee ${number}`));

  const sorted = sortEmployeesByNumber(rows);
  assert.deepEqual(sorted.map((row) => row.employeeNumber), [
    '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11',
  ]);
  assert.equal(rows.find((row) => row.id === '1').employeeNumber, '01');
});

test('equivalent number forms are deterministic and missing numbers sort last by name then ID', () => {
  const rows = [
    employee('missing-z', null, 'Zed'),
    employee('number-2', '2', 'Zulu'),
    employee('missing-b', '', 'Beta'),
    employee('number-02', '02', 'Alpha'),
    employee('missing-a', undefined, 'Beta'),
    employee('blank', '   ', 'Able'),
  ];

  assert.deepEqual(sortEmployeesByNumber(rows).map((row) => row.id), [
    'number-02', 'number-2', 'blank', 'missing-a', 'missing-b', 'missing-z',
  ]);
});

test('search and active/inactive result subsets use the same employee-number ordering', () => {
  const rows = [
    employee('e10', '10', 'Ava Ten', true),
    employee('e02', '02', 'Ava Two', false),
    employee('e01', '01', 'Bea One', true),
    employee('e03', '03', 'Ava Three', true),
  ];
  const matchingSearch = rows.filter((row) => row.fullName.startsWith('Ava'));
  const active = rows.filter((row) => row.isActive);
  const inactive = rows.filter((row) => !row.isActive);

  assert.deepEqual(sortEmployeesByNumber(matchingSearch).map((row) => row.employeeNumber), ['02', '03', '10']);
  assert.deepEqual(sortEmployeesByNumber(active).map((row) => row.employeeNumber), ['01', '03', '10']);
  assert.deepEqual(sortEmployeesByNumber(inactive).map((row) => row.employeeNumber), ['02']);
});

test('page sorts each complete API result without changing search, status filters, or displayed identifiers', () => {
  const employeeListRoute = apiRoute.slice(apiRoute.indexOf("router.get('/',"), apiRoute.indexOf("router.get('/:id'"));
  assert.match(page, /params\.set\('q', q\.trim\(\)\)/);
  assert.match(page, /params\.set\('filter', filter\)/);
  assert.match(page, /setRows\(sortEmployeesByNumber\(result\)\)/);
  assert.match(page, /\{employee\.employeeNumber\}/);
  assert.match(employeeListRoute, /prisma\.employee\.findMany\(\{[\s\S]*?where,[\s\S]*?orderBy: \[\{ isActive: 'desc' \}, \{ fullName: 'asc' \}\]/);
  assert.doesNotMatch(employeeListRoute, /skip:|take:/);
});
