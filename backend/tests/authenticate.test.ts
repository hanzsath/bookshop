import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAuthenticate, createSessionLookup, type AuthRequest } from '../src/middleware/authenticate.js';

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

test('session lookup selects only the authentication fields and hashes no extra session data', async () => {
  let receivedArgs: unknown;
  const lookup = createSessionLookup(async (args) => {
    receivedArgs = args;
    return {
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      user: {
        id: 'user-123', username: 'testuser', displayName: 'Test User', isActive: true,
        role: { name: 'admin' },
      },
    };
  });

  await lookup('hashed-session-token');

  assert.deepEqual(receivedArgs, {
    where: { tokenHash: 'hashed-session-token' },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          username: true,
          displayName: true,
          isActive: true,
          role: { select: { name: true } },
        },
      },
    },
  });
});

test('authentication accepts a valid session and preserves the request identity shape', async () => {
  const middleware = createAuthenticate(async (tokenHash) => {
    assert.equal(tokenHash, crypto.createHash('sha256').update('session-token').digest('hex'));
    return {
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'user-123', username: 'testuser', displayName: 'Test User', isActive: true,
        role: { name: 'admin' },
      },
    };
  });
  const req = makeRequest();
  const res = makeResponse();
  let nextCalled = false;

  await middleware(req, res.response as never, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.user, {
    id: 'user-123', username: 'testuser', displayName: 'Test User', role: 'admin',
  });
});

test('a request authenticated by the Viewer boundary is not looked up twice by the mounted router', async () => {
  let lookups = 0;
  const middleware = createAuthenticate(async () => {
    lookups += 1;
    return {
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'viewer-id', username: 'viewer', displayName: 'Viewer', isActive: true, role: { name: 'viewer' } },
    };
  });
  const req = makeRequest();
  const res = makeResponse();
  await middleware(req, res.response as never, () => undefined);
  await middleware(req, res.response as never, () => undefined);
  assert.equal(lookups, 1);
  assert.equal(req.user?.role, 'viewer');
});

test('authentication rejects invalid or revoked sessions with no matching database record', async () => {
  const middleware = createAuthenticate(async () => null);
  const req = makeRequest();
  const res = makeResponse();

  await middleware(req, res.response as never, () => undefined);

  assert.equal(res.getStatus(), 401);
  assert.deepEqual(res.getBody(), { error: 'Session invalid or expired' });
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
