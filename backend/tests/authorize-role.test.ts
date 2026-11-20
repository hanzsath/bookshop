import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthRequest } from '../src/middleware/authenticate.js';
import { authorizeRole } from '../src/middleware/authorize-role.js';

function invoke(role?: string) {
  let statusCode = 200;
  let payload: unknown;
  let nextCalls = 0;
  const response = {
    status(code: number) { statusCode = code; return this; },
    json(body: unknown) { payload = body; return this; },
  };
  authorizeRole('superadmin')(
    { user: role ? { id: 'user-id', username: 'actor', displayName: 'Actor', role } : undefined } as AuthRequest,
    response as never,
    () => { nextCalls += 1; },
  );
  return { statusCode, payload, nextCalls };
}

test('strict superadmin role middleware rejects unauthenticated and all other roles', () => {
  assert.deepEqual(invoke(), {
    statusCode: 401,
    payload: { error: 'Not authenticated' },
    nextCalls: 0,
  });
  for (const role of ['admin', 'user', 'viewer', 'custom']) {
    assert.deepEqual(invoke(role), {
      statusCode: 403,
      payload: { error: 'Forbidden' },
      nextCalls: 0,
    }, role);
  }
});

test('strict superadmin role middleware allows only the authenticated superadmin identity', () => {
  assert.deepEqual(invoke('superadmin'), {
    statusCode: 200,
    payload: undefined,
    nextCalls: 1,
  });
});
