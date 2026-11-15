import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutomationAuth } from '../src/middleware/automation-auth.js';

function makeRequest(token?: string) {
  return {
    get(name: string) {
      return name.toLowerCase() === 'authorization'
        ? token
        : undefined;
    },
  };
}

function makeResponse() {
  let statusCode = 200;
  let body: unknown;

  const response = {
    status(code: number) {
      statusCode = code;
      return response;
    },
    json(value: unknown) {
      body = value;
      return response;
    },
  };

  return {
    response,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

test('accepts a valid Bearer token', () => {
  const token = 'test-automation-token-with-more-than-32-chars';
  const middleware = createAutomationAuth(token);
  const req = makeRequest(`Bearer ${token}`);
  const res = makeResponse();

  let nextCalled = false;

  middleware(req as never, res.response as never, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.getStatus(), 200);
});

test('rejects a missing token', () => {
  const middleware = createAutomationAuth('test-automation-token-with-more-than-32-chars');
  const req = makeRequest();
  const res = makeResponse();

  let nextCalled = false;

  middleware(req as never, res.response as never, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.getStatus(), 401);
});

test('rejects an incorrect token', () => {
  const middleware = createAutomationAuth('correct-automation-token-with-more-than-32-chars');
  const req = makeRequest('Bearer incorrect-automation-token');
  const res = makeResponse();

  let nextCalled = false;

  middleware(req as never, res.response as never, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.getStatus(), 401);
});

test('rejects requests when automation authentication is not configured', () => {
  const middleware = createAutomationAuth(undefined);
  const req = makeRequest('Bearer some-token');
  const res = makeResponse();

  let nextCalled = false;

  middleware(req as never, res.response as never, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.getStatus(), 503);
});
