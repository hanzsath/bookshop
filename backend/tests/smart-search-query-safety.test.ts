import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { buildSmartSearchSql } from '../src/modules/search/smart-search-prisma-repository.js';
import { createPrismaSmartSearchRepository } from '../src/modules/search/smart-search-prisma-repository.js';
import type { SmartSearchCriteria } from '../src/modules/search/smart-search-service.js';

test('numeric identifier ranges use fixed text normalization and never cast identifiers', () => {
  const criteria: SmartSearchCriteria = {
    filters: [{ kind: 'barcode', operator: 'numericRange', min: '00100', max: '00200' }],
    companyIds: null, offset: 0, limit: 25,
  };
  const sql = buildSmartSearchSql(criteria, 'students');
  assert.match(sql.sql, /ltrim/);
  assert.match(sql.sql, /\^\[0-9\]\+\$/);
  assert.doesNotMatch(sql.sql, /::(?:bigint|numeric|integer)/i);
  assert.match(sql.sql, /ORDER BY st\.student_number COLLATE "C" ASC, st\.id ASC/);
  assert.equal(sql.values.includes('100'), true);
  assert.equal(sql.values.includes('200'), true);
});

test('SQL-looking name input and financial values remain bound parameters', () => {
  const malicious = "x%' OR 1=1 --";
  const criteria: SmartSearchCriteria = {
    filters: [
      { kind: 'name', operator: 'contains', value: malicious },
      { kind: 'amount', operator: 'exact', value: '7154.50' },
    ],
    companyIds: ['synthetic-company-id'], offset: 25, limit: 25,
  };
  const sql = buildSmartSearchSql(criteria, 'sales');
  assert.equal(sql.sql.includes(malicious), false);
  assert.equal(sql.values.includes(malicious), true);
  assert.equal(sql.values.some((value) => value instanceof Prisma.Decimal && value.toString() === '7154.5'), true);
  assert.equal(sql.values.includes('synthetic-company-id'), true);
  assert.match(sql.sql, /s\.created_at DESC, s\.id DESC/);
  assert.match(sql.sql, /LIMIT/);
  assert.match(sql.sql, /OFFSET/);
});

test('seller, status, and Colombo dates use original creator and sale creation time', () => {
  const criteria: SmartSearchCriteria = {
    filters: [
      { kind: 'seller', operator: 'exact', value: 'original-user' },
      { kind: 'status', value: 'void' },
      { kind: 'date', operator: 'day', start: '2026-12-02T18:30:00.000Z', endExclusive: '2026-12-03T18:30:00.000Z' },
    ],
    companyIds: null, offset: 0, limit: 25,
  };
  const sql = buildSmartSearchSql(criteria, 'sales');
  assert.match(sql.sql, /lower\(u\.username\)/);
  assert.match(sql.sql, /s\.status = \?/);
  assert.match(sql.sql, /s\.created_at >= \?/);
  assert.doesNotMatch(sql.sql, /completed_at|voided_at|payments/);
  assert.equal(sql.values.includes('original-user'), true);
  assert.equal(sql.values.includes('void'), true);
  assert.equal(sql.values.some((value) => value instanceof Date && value.toISOString() === '2026-12-02T18:30:00.000Z'), true);
});

test('numeric ranges work with identifiers larger than Number safe integer range', () => {
  const criteria: SmartSearchCriteria = {
    filters: [{ kind: 'student', operator: 'numericRange', min: '90071992547409930000', max: '90071992547409939999' }],
    companyIds: null, offset: 0, limit: 25,
  };
  const sql = buildSmartSearchSql(criteria, 'students');
  assert.equal(sql.values.includes('90071992547409930000'), true);
  assert.equal(sql.values.includes('90071992547409939999'), true);
  assert.doesNotMatch(sql.sql, /::bigint|::numeric/i);
});

test('exact barcode searches preserve case and leading zeros with C-collation equality', () => {
  const upper = buildSmartSearchSql({ filters: [{ kind: 'barcode', operator: 'exact', value: 'AbC-001', quoted: true }], companyIds: null, offset: 0, limit: 25 }, 'students');
  const lower = buildSmartSearchSql({ filters: [{ kind: 'barcode', operator: 'exact', value: 'abc-001', quoted: true }], companyIds: null, offset: 0, limit: 25 }, 'students');
  const leadingZero = buildSmartSearchSql({ filters: [{ kind: 'barcode', operator: 'exact', value: '00125', quoted: false }], companyIds: null, offset: 0, limit: 25 }, 'students');
  assert.match(upper.sql, /st\.barcode COLLATE "C" = \? COLLATE "C"/);
  assert.doesNotMatch(upper.sql, /lower\(st\.barcode\)/);
  assert.equal(upper.values.includes('AbC-001'), true);
  assert.equal(lower.values.includes('abc-001'), true);
  assert.equal(upper.values.includes('abc-001'), false);
  assert.equal(leadingZero.values.includes('00125'), true);
});

test('exact student number search retains its existing case-insensitive behavior', () => {
  const sql = buildSmartSearchSql({ filters: [{ kind: 'student', operator: 'exact', value: '00125', quoted: false }], companyIds: null, offset: 0, limit: 25 }, 'students');
  assert.match(sql.sql, /lower\(st\.student_number\) = lower\(\?\)/);
  assert.equal(sql.values.includes('00125'), true);
});

test('mocked Prisma repository preserves duplicate students and projects only allowed fields', async () => {
  const queried: unknown[] = [];
  const raw = async (query: Prisma.Sql) => {
    queried.push(query);
    return [
      { id: 'student-a', barcode: '00125', studentNumber: '0001', fullName: 'A Student', companyId: 'company-a', companyCode: 'A1', companyName: 'Alpha A' },
      { id: 'student-b', barcode: '00125', studentNumber: '0002', fullName: 'B Student', companyId: 'company-b', companyCode: 'B1', companyName: 'Alpha B' },
    ];
  };
  const prismaMock = {
    company: { async findMany(args: unknown) { queried.push(args); return []; } },
    async $transaction(callback: (tx: unknown) => Promise<unknown>) {
      const tx = { async $executeRaw(query: Prisma.Sql) { queried.push(query); return 0; }, $queryRaw: raw };
      return callback(tx);
    },
  } as unknown as import('@prisma/client').PrismaClient;
  const repository = createPrismaSmartSearchRepository(prismaMock);
  const page = await repository.searchStudents({
    filters: [{ kind: 'barcode', operator: 'exact', value: '00125', quoted: false }],
    companyIds: null, offset: 0, limit: 25,
  });
  assert.equal(page.rows.length, 2);
  assert.deepEqual(page.rows.map((row) => row.id), ['student-a', 'student-b']);
  assert.deepEqual(page.rows[0], {
    type: 'student', id: 'student-a',
    company: { id: 'company-a', code: 'A1', name: 'Alpha A' },
    student: { id: 'student-a', barcode: '00125', studentNumber: '0001', fullName: 'A Student' },
  });
  const query = queried.at(-1) as Prisma.Sql;
  assert.equal(queried.some((statement) => typeof statement === 'object' && statement !== null && 'sql' in statement && String((statement as { sql: string }).sql).includes('READ ONLY')), true);
  assert.equal(queried.some((statement) => typeof statement === 'object' && statement !== null && 'sql' in statement && String((statement as { sql: string }).sql).includes('statement_timeout')), true);
  assert.equal(query.values.includes('00125'), true);
  assert.equal(query.sql.includes('password_hash'), false);
  assert.equal(query.sql.includes('email'), false);
});

test('mocked Prisma repository emits exact decimal strings and original creator fields for sales', async () => {
  const raw = async () => [{
    id: 'sale-1', saleNumber: 'SL-00125', status: 'completed', subtotal: '7134.00',
    packingCharge: '20.00', grandTotal: '7154.00', createdAt: new Date('2026-12-03T04:00:00Z'),
    completedAt: new Date('2026-12-03T04:05:00Z'), companyId: 'company-a', companyCode: 'A1', companyName: 'Alpha',
    studentId: 'student-a', barcode: '00125', studentNumber: '00251', fullName: 'Example Student',
    creatorUsername: 'seller', creatorDisplayName: 'Seller Name',
  }];
  const prismaMock = {
    company: { async findMany() { return []; } },
    async $transaction(callback: (tx: unknown) => Promise<unknown>) {
      return callback({ async $executeRaw() { return 0; }, $queryRaw: raw });
    },
  } as unknown as import('@prisma/client').PrismaClient;
  const page = await createPrismaSmartSearchRepository(prismaMock).searchSales({
    filters: [{ kind: 'amount', operator: 'exact', value: '7154.00' }],
    companyIds: null, offset: 0, limit: 25,
  });
  assert.deepEqual(page.rows[0], {
    type: 'sale', id: 'sale-1', saleNumber: 'SL-00125',
    company: { id: 'company-a', code: 'A1', name: 'Alpha' },
    student: { id: 'student-a', barcode: '00125', studentNumber: '00251', fullName: 'Example Student' },
    amounts: { subtotal: '7134.00', packingCharge: '20.00', grandTotal: '7154.00' },
    status: 'completed', createdBy: { username: 'seller', displayName: 'Seller Name' },
    createdAt: new Date('2026-12-03T04:00:00Z'), completedAt: new Date('2026-12-03T04:05:00Z'),
  });
});
