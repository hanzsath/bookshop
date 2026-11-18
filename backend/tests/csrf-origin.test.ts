import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { createCsrfOriginProtection } from '../src/middleware/csrf-origin.js';

function invoke(
  method: string,
  path: string,
  headers: Record<string, string> = {},
) {
  let nextCalled = false;
  let statusCode = 200;
  let responseBody: unknown;
  const req = {
    method,
    path,
    get(name: string) {
      return headers[name.toLowerCase()];
    },
  } as unknown as Request;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;
  const next = (() => { nextCalled = true; }) as NextFunction;

  createCsrfOriginProtection('https://ph.sath-holdings.com')(req, res, next);
  return { nextCalled, statusCode, responseBody };
}

test('allows same-origin state-changing browser requests', () => {
  assert.equal(invoke('POST', '/sales', {
    origin: 'https://ph.sath-holdings.com',
  }).nextCalled, true);
});

test('rejects cross-origin state-changing requests, including same-site sibling origins', () => {
  const result = invoke('POST', '/settings/logo', {
    origin: 'https://attacker.sath-holdings.com',
  });
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.responseBody, { error: 'Request origin is not allowed' });
});

test('uses Referer when Origin is absent and rejects missing or opaque origins', () => {
  assert.equal(invoke('PATCH', '/settings/business', {
    referer: 'https://ph.sath-holdings.com/settings',
  }).nextCalled, true);
  assert.equal(invoke('DELETE', '/items/1').statusCode, 403);
  assert.equal(invoke('POST', '/sales', { origin: 'null' }).statusCode, 403);
});

test('does not apply CSRF checks to safe methods or bearer-authenticated automation routes', () => {
  assert.equal(invoke('GET', '/sales').nextCalled, true);
  assert.equal(invoke('OPTIONS', '/sales').nextCalled, true);
  assert.equal(invoke('POST', '/automation/stock/daily-report').nextCalled, true);
});
