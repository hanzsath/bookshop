import assert from 'node:assert/strict';
import test from 'node:test';
import { errorHandler } from '../src/middleware/error-handler.js';

test('application error logging omits the request target and redacts quoted search values', () => {
  const logged: unknown[][] = [];
  const originalError = console.error;
  console.error = (...values: unknown[]) => { logged.push(values); };
  try {
    const response = {
      headersSent: false,
      statusCode: 0,
      body: undefined as unknown,
      status(code: number) { this.statusCode = code; return this; },
      json(body: unknown) { this.body = body; return this; },
    };
    const privateQuery = 'name:"Synthetic Student" barcode:00125';
    const rawDatabaseValue = 'SyntheticStudent-007';
    errorHandler(
      Object.assign(new Error(`Failure while matching ${rawDatabaseValue}`), {
        code: 'P2010', diagnosticStage: 'smart-search-query', diagnosticRequestId: 'synthetic-request-7',
        meta: { code: 'XX000', message: `Failure at value ${rawDatabaseValue}` },
      }),
      { method: 'GET', path: '/api/search/smart', originalUrl: `/api/search/smart?q=${encodeURIComponent(privateQuery)}` } as never,
      response as never,
      (() => undefined) as never,
    );
    const serialized = JSON.stringify(logged);
    assert.equal(response.statusCode, 500);
    assert.equal(serialized.includes(privateQuery), false);
    assert.equal(serialized.includes('Synthetic Student'), false);
    assert.equal(serialized.includes('00125'), false);
    assert.equal(serialized.includes(rawDatabaseValue), false);
    assert.match(serialized, /P2010/);
    assert.match(serialized, /smart-search-query/);
    assert.match(serialized, /synthetic-request-7/);
  } finally {
    console.error = originalError;
  }
});
