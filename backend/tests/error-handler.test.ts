import test from 'node:test';
import assert from 'node:assert/strict';
import { errorHandler, logRequestError } from '../src/middleware/error-handler.js';

test('raw Prisma diagnostics log database code and sanitized message without SQL parameters', () => {
  const entries: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { entries.push(args[1]); };
  try {
    logRequestError('PUT', {
      code: 'P2010',
      meta: {
        code: '42804',
        message: 'ERROR: invalid value "student@example.com" for password token=private-token',
        query: 'SELECT private data',
        parameters: '["session-secret"]',
      },
    });
  } finally {
    console.error = original;
  }

  assert.equal(entries.length, 1);
  const entry = entries[0] as Record<string, unknown>;
  assert.equal(entry.code, 'P2010');
  assert.equal(entry.databaseCode, '42804');
  assert.equal(entry.databaseMessage, 'ERROR: invalid value "[redacted]" for password token=[redacted]');
  assert.equal(JSON.stringify(entry).includes('student@example.com'), false);
  assert.equal(JSON.stringify(entry).includes('private-token'), false);
  assert.equal(JSON.stringify(entry).includes('session-secret'), false);
  assert.equal(JSON.stringify(entry).includes('SELECT private data'), false);
});

test('request diagnostics include sanitized error identity, stage, request ID, and stack frames', () => {
  const entries: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { entries.push(args[1]); };
  try {
    const error = Object.assign(new TypeError('Invalid "private-student-value" token=private-token'), {
      diagnosticStage: 'workbook generation',
      diagnosticRequestId: 'req-abc-123',
    });
    logRequestError('POST', error);
  } finally {
    console.error = original;
  }
  const entry = entries[0] as Record<string, unknown>;
  assert.equal(entry.errorName, 'TypeError');
  assert.equal(entry.stage, 'workbook generation');
  assert.equal(entry.requestId, 'req-abc-123');
  assert.match(String(entry.stack), /error-handler\.test/);
  assert.equal(JSON.stringify(entry).includes('private-student-value'), false);
  assert.equal(JSON.stringify(entry).includes('private-token'), false);
});
