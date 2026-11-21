import assert from 'node:assert/strict';
import test from 'node:test';
import { authorize, hasRolePermission } from '../src/middleware/authorize.js';
import { revokeSessionsOnAccountStateChange } from '../src/lib/auth-security.js';
import {
  assertUserCanBeDeleted,
  deleteUserIfUnreferenced,
  getUserDeletionConflictResponse,
  isPrismaForeignKeyConflict,
  USER_DELETION_CONFLICT_MESSAGE,
  type UserDeletionReferences,
} from '../src/modules/users/user-deletion.js';

function zeroReferences(): UserDeletionReferences {
  return {
    salesCreated: 0,
    salesVoided: 0,
    payments: 0,
    stockMovements: 0,
    salaryEntries: 0,
    expenses: 0,
    settingsUpdated: 0,
    auditLogs: 0,
    attendanceMarked: 0,
    otherInvoicesCreated: 0,
    otherInvoicesVoided: 0,
  };
}

function referenceClient(references: Partial<UserDeletionReferences> = {}) {
  const observed: string[] = [];
  const count = (name: string) => async (args: unknown) => {
    observed.push(`${name}:${JSON.stringify(args)}`);
    return references[name as keyof UserDeletionReferences] ?? 0;
  };
  return {
    observed,
    client: {
      sale: { count: count('salesCreated') },
      payment: { count: count('payments') },
      stockMovement: { count: count('stockMovements') },
      salaryEntry: { count: count('salaryEntries') },
      expense: { count: count('expenses') },
      appSetting: { count: count('settingsUpdated') },
      auditLog: { count: count('auditLogs') },
      employeeAttendance: { count: count('attendanceMarked') },
      otherInvoice: { count: count('otherInvoicesCreated') },
    },
  };
}

test('historically referenced accounts are blocked and pointed to safe deactivation', async () => {
  const { client } = referenceClient({ otherInvoicesCreated: 1 });
  const deleteCalls: unknown[] = [];
  await assert.rejects(deleteUserIfUnreferenced({
    ...client,
    user: { async delete(args) { deleteCalls.push(args); return null; } },
  }, 'user-1', {
    roleName: 'user',
    isActive: true,
    remainingActiveSuperadmins: 1,
  }), (error: unknown) => error instanceof Error
    && error.message === USER_DELETION_CONFLICT_MESSAGE
    && (error as Error & { status?: number }).status === 409);
  assert.deepEqual(deleteCalls, [], 'the referenced user must not be deleted');
});

test('unreferenced accounts pass the deletion guard without rewriting related records', async () => {
  const { client, observed } = referenceClient();
  const deleteCalls: unknown[] = [];
  const references = await deleteUserIfUnreferenced({
    ...client,
    user: { async delete(args) { deleteCalls.push(args); return { id: 'unused-user' }; } },
  }, 'unused-user', {
    roleName: 'user',
    isActive: true,
    remainingActiveSuperadmins: 1,
  });
  assert.ok(observed.length >= 10, 'all restrictive historical relations are checked');
  assert.deepEqual(references, zeroReferences());
  assert.deepEqual(deleteCalls, [{ where: { id: 'unused-user' } }]);
});

test('last active superadmin cannot be deleted', () => {
  assert.throws(() => assertUserCanBeDeleted({
    roleName: 'superadmin',
    isActive: true,
    remainingActiveSuperadmins: 0,
    references: zeroReferences(),
  }), /last active superadmin/);
});

test('deactivation invalidates active sessions using the existing session architecture', async () => {
  const deleted: unknown[] = [];
  await revokeSessionsOnAccountStateChange({
    session: { async deleteMany(args) { deleted.push(args); return { count: 2 }; } },
  }, 'user-7', true, false);
  assert.deepEqual(deleted, [{ where: { userId: 'user-7' } }]);
});

test('users:manage authorization rejects unauthenticated and non-superadmin deletion attempts', async () => {
  const previous = process.env.PERMISSION_EVALUATOR_ENABLED;
  process.env.PERMISSION_EVALUATOR_ENABLED = 'false';
  try {
    assert.equal(hasRolePermission('admin', 'users:manage'), false);
    assert.equal(hasRolePermission('user', 'users:manage'), false);
    assert.equal(hasRolePermission('viewer', 'users:manage'), false);

    for (const request of [{}, { user: { id: 'admin-1', role: 'admin' } }]) {
      let status = 200;
      let payload: unknown;
      const response = {
        status(code: number) { status = code; return this; },
        json(value: unknown) { payload = value; return this; },
      };
      let passed = false;
      authorize('users:manage')(request as never, response as never, () => { passed = true; });
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(passed, false);
      assert.equal(status, request.user ? 403 : 401);
      assert.deepEqual(payload, { error: request.user ? 'Forbidden' : 'Not authenticated' });
    }
  } finally {
    if (previous === undefined) delete process.env.PERMISSION_EVALUATOR_ENABLED;
    else process.env.PERMISSION_EVALUATOR_ENABLED = previous;
  }
});

test('Prisma foreign-key errors are translated to the user deletion conflict', () => {
  assert.equal(isPrismaForeignKeyConflict({ code: 'P2003' }), true);
  assert.equal(isPrismaForeignKeyConflict({ code: 'P2025' }), false);
  assert.equal(isPrismaForeignKeyConflict(new Error('failure')), false);
  assert.deepEqual(getUserDeletionConflictResponse({ code: 'P2003' }), {
    status: 409,
    body: { error: USER_DELETION_CONFLICT_MESSAGE },
  });
  assert.equal(getUserDeletionConflictResponse(new Error('unrelated failure')), null);
});
