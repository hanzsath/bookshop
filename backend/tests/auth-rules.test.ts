import assert from 'node:assert/strict';
import test from 'node:test';
import { LoginSchema } from '../src/modules/auth/auth-rules.js';

const validLogin = {
  username: 'bookshop-user',
  password: 'a valid password',
  turnstileToken: 'turnstile-token',
};

test('login validation preserves existing username and password limits', () => {
  assert.equal(LoginSchema.safeParse(validLogin).success, true);
  assert.equal(LoginSchema.safeParse({ ...validLogin, username: 'u'.repeat(80) }).success, true);
  assert.equal(LoginSchema.safeParse({ ...validLogin, password: 'p'.repeat(200) }).success, true);
  assert.equal(LoginSchema.safeParse({ ...validLogin, username: 'u'.repeat(81) }).success, false);
  assert.equal(LoginSchema.safeParse({ ...validLogin, password: 'p'.repeat(201) }).success, false);
});

test('login validation rejects blank credentials and oversized Turnstile tokens', () => {
  assert.equal(LoginSchema.safeParse({ ...validLogin, username: '' }).success, false);
  assert.equal(LoginSchema.safeParse({ ...validLogin, password: '' }).success, false);
  assert.equal(LoginSchema.safeParse({ ...validLogin, turnstileToken: 't'.repeat(2049) }).success, false);
});
