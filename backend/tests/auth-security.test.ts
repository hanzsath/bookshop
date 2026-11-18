import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DUMMY_PASSWORD_HASH,
  revokeSessionsOnAccountStateChange,
  verifyLoginCredentials,
} from '../src/lib/auth-security.js';

test('unknown login identifiers perform password verification against the dummy hash', async () => {
  const calls: Array<[string, string]> = [];
  const valid = await verifyLoginCredentials(null, 'candidate-password', async (hash, password) => {
    calls.push([hash, password]);
    return true;
  });

  assert.equal(valid, false);
  assert.deepEqual(calls, [[DUMMY_PASSWORD_HASH, 'candidate-password']]);
});

test('inactive users are password-verified but never accepted', async () => {
  let verificationCount = 0;
  const valid = await verifyLoginCredentials(
    { passwordHash: 'stored-hash', isActive: false },
    'candidate-password',
    async (hash, password) => {
      verificationCount += 1;
      assert.equal(hash, 'stored-hash');
      assert.equal(password, 'candidate-password');
      return true;
    },
  );

  assert.equal(verificationCount, 1);
  assert.equal(valid, false);
});

test('active users are accepted only when password verification succeeds', async () => {
  const validUser = await verifyLoginCredentials(
    { passwordHash: 'stored-hash', isActive: true },
    'candidate-password',
    async () => true,
  );
  const invalidPassword = await verifyLoginCredentials(
    { passwordHash: 'stored-hash', isActive: true },
    'candidate-password',
    async () => false,
  );

  assert.equal(validUser, true);
  assert.equal(invalidPassword, false);
});

test('account activation state changes revoke sessions in either direction', async () => {
  const calls: unknown[] = [];
  const client = {
    session: {
      async deleteMany(args: { where: { userId: string } }) {
        calls.push(args);
        return { count: 1 };
      },
    },
  };

  await revokeSessionsOnAccountStateChange(client, 'user-1', true, false);
  await revokeSessionsOnAccountStateChange(client, 'user-2', false, true);
  await revokeSessionsOnAccountStateChange(client, 'user-3', true, true);

  assert.deepEqual(calls, [
    { where: { userId: 'user-1' } },
    { where: { userId: 'user-2' } },
  ]);
});
