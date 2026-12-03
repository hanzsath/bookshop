import assert from 'node:assert/strict';
import test from 'node:test';
import { colomboMidnightUtc } from '../src/modules/search/smart-search-date.js';
import { createSmartSearchService, SmartSearchServiceError, type SmartCompany, type SmartSearchCriteria, type SmartSearchRepository } from '../src/modules/search/smart-search-service.js';

const alpha: SmartCompany = { id: 'company-alpha', code: 'ALPHA1', name: 'Alpha School', isActive: true };
const beta: SmartCompany = { id: 'company-beta', code: 'ALPHA2', name: 'Alpha College', isActive: false };
const superadmin = 'superadmin';

function repository(overrides: Partial<SmartSearchRepository> = {}) {
  const calls: { method: string; args?: unknown }[] = [];
  const repo: SmartSearchRepository = {
    async findCompanyByExactCode(value) { calls.push({ method: 'code', args: value }); return value.toLowerCase() === 'alpha1' ? [alpha] : []; },
    async findCompaniesByExactName(value) { calls.push({ method: 'name', args: value }); return value === 'Alpha School' ? [alpha] : []; },
    async findCompaniesByPartial(value) { calls.push({ method: 'partial', args: value }); return value.toLowerCase() === 'alpha' ? [alpha, beta] : []; },
    async searchSales(criteria) { calls.push({ method: 'sales', args: criteria }); return { rows: [{ type: 'sale', id: 'sale-1' }], hasMore: false }; },
    async searchStudents(criteria) { calls.push({ method: 'students', args: criteria }); return { rows: [{ type: 'student', id: 'student-1' }], hasMore: true }; },
    async investigate(criteria, filter, memberPage, memberLimit, groupId) {
      calls.push({ method: 'investigate', args: { criteria, filter, memberPage, memberLimit, groupId } });
      return { groups: [{ id: 'synthetic-group', category: filter.kind === 'duplicate' ? filter.target === 'barcode' ? 'duplicateBarcode' : 'multipleCompletedSales' : filter.target === 'sale' ? 'missingSale' : 'missingBarcode', title: 'Synthetic investigation', summary: {}, members: [], memberPagination: { page: memberPage, limit: memberLimit, hasMore: false } }], hasMore: true };
    },
    ...overrides,
  };
  return { repo, calls };
}

function expectServiceError(promise: Promise<unknown>, code: string, status: number) {
  return assert.rejects(promise, (error: unknown) => error instanceof SmartSearchServiceError && error.code === code && error.status === status);
}

test('identifier-only queries return student records, including students with no sale', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'barcode:00125', page: 1, limit: 25, role: superadmin });
  assert.equal(result.category, 'students');
  assert.deepEqual(result.records, [{ type: 'student', id: 'student-1' }]);
  assert.deepEqual(result.pagination, { page: 1, limit: 25, hasMore: true });
  assert.equal(calls.find(({ method }) => method === 'students')?.method, 'students');
  assert.equal(calls.some(({ method }) => method === 'sales'), false);
});

test('financial, name, and status combinations return sale records with student filters applied', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'name:"Student Name" amount:7154 status:completed', page: 2, limit: 10, role: superadmin });
  assert.equal(result.category, 'sales');
  assert.equal(result.pagination.page, 2);
  const criteria = calls.find(({ method }) => method === 'sales')?.args as SmartSearchCriteria;
  assert.deepEqual(criteria.filters.map(({ kind }) => kind), ['name', 'amount', 'status']);
  assert.equal(criteria.offset, 10);
  assert.equal(criteria.companyIds, null);
});

test('no explicit company filter defaults to all companies and includes historical inactive companies', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'amount:1', page: 1, limit: 25, role: superadmin });
  assert.deepEqual(result.scope, { kind: 'all' });
  const criteria = calls.find(({ method }) => method === 'sales')?.args as SmartSearchCriteria;
  assert.equal(criteria.companyIds, null);
});

test('exact code wins over exact name and partial company matching', async () => {
  const { repo, calls } = repository();
  await createSmartSearchService(repo).search({ query: 'company:ALPHA1 amount:1', page: 1, limit: 25, role: superadmin });
  assert.deepEqual(calls.slice(0, 1), [{ method: 'code', args: 'ALPHA1' }]);
  const criteria = calls.find(({ method }) => method === 'sales')?.args as SmartSearchCriteria;
  assert.deepEqual(criteria.companyIds, ['company-alpha']);
});

test('multiple company values OR together, deduplicate resolved IDs, and retain inactive matches', async () => {
  const mock = repository({
    async findCompanyByExactCode(value) {
      if (value === 'ALPHA1') return [alpha];
      if (value === 'ALPHA2') return [beta];
      return [];
    },
  });
  const result = await createSmartSearchService(mock.repo).search({ query: 'company:ALPHA1,ALPHA2 amount:1', page: 1, limit: 25, role: superadmin });
  assert.deepEqual(result.scope, { kind: 'companies', companyCodes: ['ALPHA1', 'ALPHA2'], resolved: true });
  const criteria = mock.calls.find(({ method }) => method === 'sales')?.args as SmartSearchCriteria;
  assert.deepEqual(criteria.companyIds, ['company-alpha', 'company-beta']);
});

test('unmatched company returns an empty scoped response and never falls back to global search', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'company:UNKNOWN amount:1', page: 1, limit: 25, role: superadmin });
  assert.deepEqual(result.records, []);
  assert.deepEqual(result.scope, { kind: 'companies', companyCodes: ['UNKNOWN'], resolved: false });
  assert.equal(calls.some(({ method }) => method === 'sales' || method === 'students'), false);
});

test('partially unresolved multi-company scope is rejected instead of silently narrowing', async () => {
  const { repo } = repository({ async findCompanyByExactCode(value) { return value === 'ALPHA1' ? [alpha] : []; } });
  await expectServiceError(createSmartSearchService(repo).search({ query: 'company:ALPHA1,UNKNOWN amount:1', page: 1, limit: 25, role: superadmin }), 'UNKNOWN_COMPANY', 422);
});

test('ambiguous partial company match is rejected with a bounded candidate list', async () => {
  const { repo } = repository();
  await expectServiceError(createSmartSearchService(repo).search({ query: 'company:alpha amount:1', page: 1, limit: 25, role: superadmin }), 'AMBIGUOUS_COMPANY', 422);
});

test('all supported financial predicates remain typed exact decimal strings for repository mapping', async () => {
  const { repo, calls } = repository();
  await createSmartSearchService(repo).search({ query: 'amount:7154.50 subtotal:7100-7200 packing:20', page: 1, limit: 25, role: superadmin });
  const criteria = calls.find(({ method }) => method === 'sales')?.args as SmartSearchCriteria;
  assert.deepEqual(criteria.filters, [
    { kind: 'amount', operator: 'exact', value: '7154.50' },
    { kind: 'subtotal', operator: 'range', min: '7100.00', max: '7200.00' },
    { kind: 'packing', operator: 'exact', value: '20.00' },
  ]);
});

test('date filters become absolute Colombo midnight bounds independent of host timezone', async () => {
  assert.equal(colomboMidnightUtc('2026-12-03').toISOString(), '2026-12-02T18:30:00.000Z');
  assert.equal(colomboMidnightUtc('2026-12-04').toISOString(), '2026-12-03T18:30:00.000Z');
  const { repo, calls } = repository();
  await createSmartSearchService(repo).search({ query: 'date:2026-12-03', page: 1, limit: 25, role: superadmin });
  const criteria = calls.find(({ method }) => method === 'sales')?.args as SmartSearchCriteria;
  assert.deepEqual(criteria.filters[0], { kind: 'date', operator: 'day', start: '2026-12-02T18:30:00.000Z', endExclusive: '2026-12-03T18:30:00.000Z' });
});

test('investigation commands execute through the repository and return distinct categories', async () => {
  const expected = new Map([['duplicate:barcode', 'duplicateBarcode'], ['duplicate:student', 'multipleCompletedSales'], ['missing:sale', 'missingSale'], ['missing:barcode', 'missingBarcode']]);
  for (const [query, category] of expected) {
    const { repo, calls } = repository();
    const result = await createSmartSearchService(repo).search({ query, page: 1, limit: 25, role: superadmin });
    assert.equal(result.category, category);
    assert.equal(calls.filter(({ method }) => method === 'investigate').length, 1);
    assert.equal(result.pagination.hasMore, true);
  }
});

test('investigation allows company and name filters, and member pagination is bounded', async () => {
  const { repo, calls } = repository();
  await createSmartSearchService(repo).search({ query: 'company:ALPHA1 name:"Student Name" duplicate:barcode', page: 1, limit: 25, groupId: '00125', memberPage: 3, memberLimit: 20, role: superadmin });
  const call = calls.find(({ method }) => method === 'investigate')?.args as { criteria: SmartSearchCriteria; filter: unknown; memberPage: number; memberLimit: number; groupId?: string };
  assert.deepEqual(call.criteria.companyIds, ['company-alpha']);
  assert.deepEqual(call.criteria.filters, [{ kind: 'name', operator: 'contains', value: 'Student Name' }]);
  assert.equal(call.memberPage, 3); assert.equal(call.memberLimit, 20); assert.equal(call.groupId, '00125');
});

test('investigation caps combined group-member payloads at 500 records', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'duplicate:barcode', page: 1, limit: 100, memberPage: 1, memberLimit: 50, role: superadmin });
  const call = calls.find(({ method }) => method === 'investigate')?.args as { memberLimit: number };
  assert.equal(call.memberLimit, 5);
  assert.equal((result.records[0] as { memberPagination: { limit: number } }).memberPagination.limit, 5);
  assert.ok(result.records.length * call.memberLimit <= 500);
});

test('default investigation group pages cap member previews to the 500-row response budget', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'missing:sale', page: 1, limit: 25, memberPage: 1, memberLimit: 50, role: superadmin });
  const call = calls.find(({ method }) => method === 'investigate')?.args as { memberLimit: number };
  assert.equal(call.memberLimit, 20);
  assert.equal((result.records[0] as { memberPagination: { limit: number } }).memberPagination.limit, 20);
  assert.ok(result.records.length * call.memberLimit <= 500);
});

test('group expansion retains the bounded per-group member page size', async () => {
  const { repo, calls } = repository();
  await createSmartSearchService(repo).search({ query: 'duplicate:barcode', page: 1, limit: 100, groupId: '00125', memberPage: 2, memberLimit: 50, role: superadmin });
  const call = calls.find(({ method }) => method === 'investigate')?.args as { memberPage: number; memberLimit: number; groupId?: string };
  assert.equal(call.groupId, '00125');
  assert.equal(call.memberPage, 2);
  assert.equal(call.memberLimit, 50);
});

test('unknown company investigation scope remains empty and never calls the investigation repository', async () => {
  const { repo, calls } = repository();
  const result = await createSmartSearchService(repo).search({ query: 'company:UNKNOWN duplicate:barcode', page: 1, limit: 25, role: superadmin });
  assert.equal(result.category, 'duplicateBarcode');
  assert.deepEqual(result.scope, { kind: 'companies', companyCodes: ['UNKNOWN'], resolved: false });
  assert.deepEqual(result.records, []);
  assert.equal(calls.some(({ method }) => method === 'investigate'), false);
});

test('unauthorized investigations and invalid member pagination never reach the repository', async () => {
  const { repo, calls } = repository();
  await expectServiceError(createSmartSearchService(repo).search({ query: 'duplicate:barcode', page: 1, limit: 25, role: 'admin' }), 'FORBIDDEN', 403);
  await expectServiceError(createSmartSearchService(repo).search({ query: 'duplicate:barcode', page: 1, limit: 25, memberPage: 0, role: superadmin }), 'INVALID_MEMBER_PAGINATION', 400);
  assert.equal(calls.length, 0);
});

test('ordinary, unknown, and malformed commands are rejected by the API service', async () => {
  for (const query of ['00125', 'unknown:value', 'amount:1 amount:2']) {
    const { repo, calls } = repository();
    await expectServiceError(createSmartSearchService(repo).search({ query, page: 1, limit: 25, role: superadmin }), 'INVALID_SMART_SEARCH', 400);
    assert.equal(calls.length, 0);
  }
});

test('service independently denies non-Superadmin roles before company or record lookup', async () => {
  const { repo, calls } = repository();
  await expectServiceError(createSmartSearchService(repo).search({ query: 'amount:1', page: 1, limit: 25, role: 'admin' }), 'FORBIDDEN', 403);
  assert.equal(calls.length, 0);
});

test('pagination limits are validated before repository execution', async () => {
  const { repo, calls } = repository();
  await expectServiceError(createSmartSearchService(repo).search({ query: 'amount:1', page: 1001, limit: 25, role: superadmin }), 'INVALID_PAGE', 400);
  await expectServiceError(createSmartSearchService(repo).search({ query: 'amount:1', page: 1, limit: 101, role: superadmin }), 'INVALID_LIMIT', 400);
  assert.equal(calls.length, 0);
});
