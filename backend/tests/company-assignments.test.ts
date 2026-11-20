import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignActiveUsersToCompany,
  assignUserToActiveCompanies,
} from '../src/lib/company-assignments.js';

function makeTransaction({ companies = [], users = [] }: { companies?: string[]; users?: string[] } = {}) {
  const calls: Array<{ data: Array<{ userId: string; companyId: string }>; skipDuplicates: true }> = [];
  const queries: unknown[] = [];
  const tx = {
    company: {
      async findMany(args: unknown) {
        queries.push({ type: 'companies', args });
        return companies.map((id) => ({ id }));
      },
    },
    user: {
      async findMany(args: unknown) {
        queries.push({ type: 'users', args });
        return users.map((id) => ({ id }));
      },
    },
    userCompany: {
      async createMany(args: typeof calls[number]) {
        calls.push(args);
        return { count: args.data.length };
      },
    },
  };
  return { tx, calls, queries };
}

test('new users are assigned to all active companies without duplicate assignments', async () => {
  const fixture = makeTransaction({ companies: ['active-a', 'active-b'] });
  await assignUserToActiveCompanies(fixture.tx, 'new-user');

  assert.deepEqual(fixture.queries, [{
    type: 'companies',
    args: { where: { isActive: true }, select: { id: true } },
  }]);
  assert.deepEqual(fixture.calls, [{
    data: [
      { userId: 'new-user', companyId: 'active-a' },
      { userId: 'new-user', companyId: 'active-b' },
    ],
    skipDuplicates: true,
  }]);
});

test('new companies are assigned to all active users without changing roles or permissions', async () => {
  const fixture = makeTransaction({ users: ['active-a', 'active-b'] });
  await assignActiveUsersToCompany(fixture.tx, 'new-company');

  assert.deepEqual(fixture.queries, [{
    type: 'users',
    args: { where: { isActive: true }, select: { id: true } },
  }]);
  assert.deepEqual(fixture.calls, [{
    data: [
      { userId: 'active-a', companyId: 'new-company' },
      { userId: 'active-b', companyId: 'new-company' },
    ],
    skipDuplicates: true,
  }]);
});

test('assignment helpers avoid empty bulk writes', async () => {
  const emptyCompanies = makeTransaction();
  await assignUserToActiveCompanies(emptyCompanies.tx, 'new-user');
  assert.deepEqual(emptyCompanies.calls, []);

  const emptyUsers = makeTransaction();
  await assignActiveUsersToCompany(emptyUsers.tx, 'new-company');
  assert.deepEqual(emptyUsers.calls, []);
});
