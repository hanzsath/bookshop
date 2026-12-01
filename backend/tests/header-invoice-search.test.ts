import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { headerInvoiceSearchPartialWhere, headerInvoiceSearchWhere, planHeaderInvoiceSearchPage } from '../src/modules/search/header-invoice-search.js';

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

test('partial identifier lookup stays company-scoped, preserves leading-zero strings, and excludes exact hits', () => {
  assert.deepEqual(headerInvoiceSearchWhere('company-id', '00042', 'partial'), {
    companyId: 'company-id',
    student: { is: { OR: [
      { studentNumber: { contains: '00042', mode: 'insensitive' } },
      { barcode: { contains: '00042', mode: 'insensitive' } },
    ] } },
  });
  assert.deepEqual(headerInvoiceSearchPartialWhere('company-id', '00042'), {
    companyId: 'company-id',
    AND: [
      headerInvoiceSearchWhere('company-id', '00042', 'partial'),
      { NOT: headerInvoiceSearchWhere('company-id', '00042', 'exact') },
    ],
  });
});

test('result pages place exact invoices before partial matches and bound deep pagination', () => {
  assert.deepEqual(planHeaderInvoiceSearchPage(4, 20, 0, 10), {
    total: 24, exactSkip: 0, exactTake: 4, partialSkip: 0, partialTake: 6,
    nextOffset: 10, hasMore: true, truncated: false,
  });
  assert.deepEqual(planHeaderInvoiceSearchPage(4, 20, 10, 10), {
    total: 24, exactSkip: 4, exactTake: 0, partialSkip: 6, partialTake: 10,
    nextOffset: 20, hasMore: true, truncated: false,
  });
  assert.equal(planHeaderInvoiceSearchPage(4, 6000, 4990, 20).truncated, true);
});

test('header search route returns bounded invoice records and uses existing company authorization', async () => {
  const route = await readFile(new URL('../src/modules/search/routes.ts', import.meta.url), 'utf8');
  assert.match(route, /router\.use\(authenticate\)/);
  assert.match(route, /authorizeCompany\('students:view'/);
  assert.match(route, /take:\s*limit/);
  assert.match(route, /orderBy:\s*\[\{ createdAt: 'desc' \}, \{ id: 'desc' \}\]/);
  assert.match(route, /headerInvoiceSearchWhere\(companyId, q\)/);
  assert.match(route, /\(req as AuthRequest\)\.user!\.role === 'viewer'/);
  assert.match(route, /headerInvoiceSearchPartialWhere\(companyId, q\)/);
  assert.match(route, /hasMore:\s*page.hasMore/);
  assert.match(route, /student:\s*sale.student/);
  assert.match(route, /grandTotal:\s*sale.grandTotal.toString\(\)/);
  assert.match(route, /res\.json\(\{\s*sales:/s);
  assert.doesNotMatch(route, /prisma\.student\.findMany/);
  assert.doesNotMatch(route, /saleNumber:\s*\{ contains/);
  assert.doesNotMatch(route, /fullName:\s*\{ contains/);
});

