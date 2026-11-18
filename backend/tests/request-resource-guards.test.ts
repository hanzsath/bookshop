import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { EventEmitter, once } from 'node:events';
import { createRequestConcurrencyLimit } from '../src/lib/request-concurrency.js';
import { MAX_REQUEST_TARGET_BYTES, requestTargetLimit } from '../src/lib/query-bounds.js';

test('request target middleware rejects requests beyond its byte limit', async () => {
  const app = express();
  app.use('/api', requestTargetLimit());
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/echo', (_req, res) => res.json({ ok: true }));
  app.get('/api/ip', (req, res) => res.json({ ip: req.ip, socket: req.socket.remoteAddress }));
  app.post('/api/body', (_req, res) => res.json({ ok: true }));
  app.use((error: { status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (error.status === 413) return res.status(413).json({ error: 'Payload too large' });
    return next(error);
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const spoofedForwardingHeader = await fetch(`${base}/api/ip`, {
      headers: { 'x-forwarded-for': '203.0.113.99' },
    });
    const ipResult = await spoofedForwardingHeader.json() as { ip: string; socket: string };
    assert.equal(ipResult.ip, ipResult.socket);
    assert.notEqual(ipResult.ip, '203.0.113.99');

    const withinLimit = await fetch(`${base}/api/echo?q=${'x'.repeat(MAX_REQUEST_TARGET_BYTES - 15)}`);
    assert.equal(withinLimit.status, 200);

    const tooLong = await fetch(`${base}/api/echo?q=${'x'.repeat(MAX_REQUEST_TARGET_BYTES)}`);
    assert.equal(tooLong.status, 414);
    assert.deepEqual(await tooLong.json(), { error: 'Request target is too long' });

    const oversizedBody = await fetch(`${base}/api/body`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: 'x'.repeat(1024 * 1024) }),
    });
    assert.equal(oversizedBody.status, 413);
    await oversizedBody.arrayBuffer();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('concurrency limiter rejects excess exports and releases slots once response closes', () => {
  const limit = createRequestConcurrencyLimit(2, 45);
  const invoke = () => {
    const response = Object.assign(new EventEmitter(), {
      statusCode: 200,
      headers: {} as Record<string, string>,
      payload: undefined as unknown,
      setHeader(name: string, value: string) { this.headers[name] = value; return this; },
      status(code: number) { this.statusCode = code; return this; },
      json(payload: unknown) { this.payload = payload; return this; },
    });
    let nextCalls = 0;
    limit({} as never, response as unknown as import('express').Response, () => { nextCalls += 1; });
    return { response, nextCalls: () => nextCalls };
  };

  const first = invoke();
  const second = invoke();
  const rejected = invoke();
  assert.equal(first.nextCalls(), 1);
  assert.equal(second.nextCalls(), 1);
  assert.equal(rejected.nextCalls(), 0);
  assert.equal(rejected.response.statusCode, 429);
  assert.equal(rejected.response.headers['Retry-After'], '45');
  assert.deepEqual(rejected.response.payload, { error: 'Too many exports are running. Retry shortly.' });

  first.response.emit('finish');
  first.response.emit('close');
  assert.equal(invoke().nextCalls(), 1);
  second.response.emit('close');
});
