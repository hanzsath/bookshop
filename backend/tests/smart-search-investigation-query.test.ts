import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { createPrismaSmartSearchRepository } from '../src/modules/search/smart-search-prisma-repository.js';

function makeRepository(returnRows: Record<string, unknown>[] = []) {
  const statements: Prisma.Sql[] = [];
  const prisma = {
    async $transaction(callback: (tx: unknown) => Promise<unknown>) {
      return callback({
        async $executeRaw(query: Prisma.Sql) { statements.push(query); return 0; },
        async $queryRaw(query: Prisma.Sql) { statements.push(query); return returnRows; },
      });
    },
    company: { async findMany() { return []; } },
  } as unknown as import('@prisma/client').PrismaClient;
  return { repository: createPrismaSmartSearchRepository(prisma), statements };
}

const criteria = (filters = [], companyIds: string[] | null = null) => ({ filters, companyIds, offset: 0, limit: 25 });

test('duplicate barcode query groups exact stored values and bounds distinct student members', async () => {
  const fixture = [{ groupId: '00125', barcode: '00125', recordCount: 2, companyCount: 2, memberCount: 2,
    members: [{ id: 's1', barcode: '00125', studentNumber: '1', fullName: 'A', companyCode: 'A' }, { id: 's2', barcode: '00125', studentNumber: '2', fullName: 'B', companyCode: 'B' }] }];
  const { repository, statements } = makeRepository(fixture);
  const maliciousGroup = "00125' OR 1=1 --";
  const result = await repository.investigate(criteria([{ kind: 'name', operator: 'contains', value: "x' OR 1=1 --" }], ['company-id']), { kind: 'duplicate', target: 'barcode' }, 1, 10, maliciousGroup);
  const query = statements.at(-1)!;
  assert.match(query.sql, /GROUP BY barcode COLLATE "C" HAVING COUNT\(DISTINCT id\) > 1/);
  assert.match(query.sql, /f\.barcode COLLATE "C" = p\.barcode COLLATE "C"/);
  assert.match(query.sql, /COUNT\(DISTINCT company_id\)/);
  assert.match(query.sql, /st\.barcode !~ '\^\[\[:space:\]\]\*\$'/);
  assert.doesNotMatch(query.sql, /st\.is_active = TRUE/);
  assert.doesNotMatch(query.sql, /lower\(st\.barcode\)|password_hash|email/);
  assert.ok(query.values.includes("x' OR 1=1 --"));
  assert.ok(query.values.includes(maliciousGroup));
  assert.equal(query.sql.includes(maliciousGroup), false);
  assert.ok(query.values.includes('company-id'));
  assert.equal(result.groups[0].id, '00125');
  assert.equal(result.groups[0].memberPagination.hasMore, false);
});

test('duplicate student query scopes groups by company and student and counts only completed sales', async () => {
  const { repository, statements } = makeRepository([{ groupId: 'company:student', saleCount: 2, student: { id: 'student', studentNumber: '001', fullName: 'A' }, members: [] }]);
  await repository.investigate(criteria([], ['company-id']), { kind: 'duplicate', target: 'student' }, 1, 10);
  const query = statements.at(-1)!;
  assert.match(query.sql, /s\.status = 'completed'/);
  assert.match(query.sql, /GROUP BY company_id, student_id/);
  assert.match(query.sql, /HAVING COUNT\(\*\) > 1/);
  assert.match(query.sql, /grand_total::text/);
  assert.ok(query.values.includes('company-id'));
  assert.equal(query.sql.includes('draft'), false);
  assert.equal(query.sql.includes('void'), false);
});

test('duplicate student group expansion is revalidated against both resolved company and student UUIDs', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const studentId = '22222222-2222-4222-8222-222222222222';
  const { repository, statements } = makeRepository([]);
  await repository.investigate(criteria([], [companyId]), { kind: 'duplicate', target: 'student' }, 2, 10, `${companyId}:${studentId}`);
  const query = statements.at(-1)!;
  assert.match(query.sql, /s\.company_id = \?::uuid AND s\.student_id = \?::uuid/);
  assert.equal(query.values.filter((value) => value === companyId).length, 2);
  assert.ok(query.values.includes(studentId));
});

test('missing sale query uses active students and a company-correlated completed-sale NOT EXISTS', async () => {
  const { repository, statements } = makeRepository([]);
  await repository.investigate(criteria([], ['company-id']), { kind: 'missing', target: 'sale' }, 1, 10);
  const query = statements.at(-1)!;
  assert.match(query.sql, /st\.is_active = TRUE/);
  assert.match(query.sql, /NOT EXISTS \(SELECT 1 FROM sales completed/);
  assert.match(query.sql, /completed\.student_id=st\.id AND completed\.company_id=st\.company_id AND completed\.status='completed'/);
  assert.match(query.sql, /draftAndVoided/);
  assert.ok(query.values.includes('company-id'));
});

test('missing-sale group expansion keeps active, company, and no-completed-sale predicates', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const studentId = '22222222-2222-4222-8222-222222222222';
  const { repository, statements } = makeRepository([]);
  await repository.investigate(criteria([], [companyId]), { kind: 'missing', target: 'sale' }, 1, 10, studentId);
  const query = statements.at(-1)!;
  assert.match(query.sql, /st\.id = \?::uuid/);
  assert.match(query.sql, /st\.company_id IN \(\?::uuid\)/);
  assert.match(query.sql, /st\.is_active = TRUE/);
  assert.match(query.sql, /NOT EXISTS/);
  assert.equal(query.values.includes(studentId), true);
  assert.equal(query.values.includes(companyId), true);
});

test('missing barcode uses whitespace classification without rejecting alphanumeric nonempty codes', async () => {
  const { repository, statements } = makeRepository([]);
  await repository.investigate(criteria(), { kind: 'missing', target: 'barcode' }, 1, 10);
  const query = statements.at(-1)!;
  assert.match(query.sql, /st\.barcode IS NULL OR st\.barcode ~ '\^\[\[:space:\]\]\*\$'/);
  assert.match(query.sql, /st\.is_active = TRUE/);
  assert.doesNotMatch(query.sql, /barcode::(?:bigint|numeric|integer)|barcode ~ '\^\[0-9\]/i);
});
