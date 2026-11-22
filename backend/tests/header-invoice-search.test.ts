import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { headerInvoiceSearchWhere } from '../src/modules/search/header-invoice-search.js';

test('header search matches exact student number or barcode without converting leading zeros', () => {
  const where = headerInvoiceSearchWhere('company-id', '00100');
  assert.deepEqual(where, {
    companyId: 'company-id',
    student: {
      is: {
        OR: [
          { studentNumber: { equals: '00100', mode: 'insensitive' } },
          { barcode: { equals: '00100', mode: 'insensitive' } },
        ],
      },
    },
  });
});

test('header search route returns only bounded, newest-first invoice records and uses existing company authorization', async () => {
  const route = await readFile(new URL('../src/modules/search/routes.ts', import.meta.url), 'utf8');
  assert.match(route, /router\.use\(authenticate\)/);
  assert.match(route, /authorizeCompany\('students:view'/);
  assert.match(route, /take:\s*limit/);
  assert.match(route, /orderBy:\s*\[\{ createdAt: 'desc' \}, \{ id: 'desc' \}\]/);
  assert.match(route, /headerInvoiceSearchWhere\(companyId, q\)/);
  assert.match(route, /res\.json\(\{\s*sales:/s);
  assert.doesNotMatch(route, /prisma\.student\.findMany/);
  assert.doesNotMatch(route, /saleNumber:\s*\{ contains/);
  assert.doesNotMatch(route, /fullName:\s*\{ contains/);
});

