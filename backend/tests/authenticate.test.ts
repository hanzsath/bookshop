import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthenticate, type AuthRequest } from '../src/middleware/authenticate.js';

function makeRequest(token = 'session-token') {
  return { cookies: token ? { session_token: token } : {} } as AuthRequest;
}

function makeResponse() {
  let statusCode = 200;
  let body: unknown;
  const response = {
    status(code: number) { statusCode = code; return response; },
    json(value: unknown) { body = value; return response; },
  };
  return { response, getStatus: () => statusCode, getBody: () => body };
}

test('authentication forwards session database failures to Express error middleware', async () => {
  const databaseError = new Error('database unavailable');
  const middleware = createAuthenticate(async () => { throw databaseError; });
  const req = makeRequest();
  const res = makeResponse();
  let forwarded: unknown;

  await middleware(req, res.response as never, (error?: unknown) => { forwarded = error; });

  assert.equal(forwarded, databaseError);
});

test('authentication rejects missing tokens without looking up a session', async () => {
  let lookupCalled = false;
  const middleware = createAuthenticate(async () => {
    lookupCalled = true;
    return null;
  });
  const req = makeRequest('');
  const res = makeResponse();

  await middleware(req, res.response as never, () => undefined);

  assert.equal(lookupCalled, false);
  assert.equal(res.getStatus(), 401);
  assert.deepEqual(res.getBody(), { error: 'Not authenticated' });
});

test('authentication rejects expired sessions', async () => {
  const middleware = createAuthenticate(async () => ({
    expiresAt: new Date(Date.now() - 60_000),
    user: {
      id: 'user-123',
      username: 'testuser',
      displayName: 'Test User',
      isActive: true,
      role: { name: 'user' },
    },
  }));

  const req = makeRequest();
  const res = makeResponse();
  let nextCalled = false;

  await middleware(req, res.response as never, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.getStatus(), 401);
  assert.deepEqual(res.getBody(), {
    error: 'Session invalid or expired',
  });
  assert.equal(req.user, undefined);
});

test('authentication rejects sessions belonging to inactive users', async () => {
  const middleware = createAuthenticate(async () => ({
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: 'user-123',
      username: 'testuser',
      displayName: 'Test User',
      isActive: false,
      role: { name: 'user' },
    },
  }));

  const req = makeRequest();
  const res = makeResponse();
  let nextCalled = false;

  await middleware(req, res.response as never, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.getStatus(), 401);
  assert.deepEqual(res.getBody(), {
    error: 'Session invalid or expired',
  });
  assert.equal(req.user, undefined);
});
