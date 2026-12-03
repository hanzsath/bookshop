import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import jitiFactory from 'jiti';

const jiti = jitiFactory(import.meta.url);
const { api } = jiti('../src/lib/api.ts');

test('GET forwards an optional signal and remains backward compatible without one', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  const controller = new AbortController();
  assert.deepEqual(await api.get('/probe', { signal: controller.signal }), { ok: true });
  assert.deepEqual(await api.get('/legacy'), { ok: true });

  assert.equal(calls[0].init.signal, controller.signal);
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[1].init.signal, undefined);
  assert.equal(calls[1].init.credentials, 'include');
});

test('HTTP failures and genuine network failures continue to reject normally', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({ error: 'Forbidden', code: 'FORBIDDEN' }),
    { status: 403, statusText: 'Forbidden', headers: { 'Content-Type': 'application/json' } },
  ));
  await assert.rejects(api.get('/forbidden'), (error) => {
    assert.equal(error.status, 403);
    assert.equal(error.message, 'Forbidden');
    assert.equal(error.body.code, 'FORBIDDEN');
    return true;
  });

  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network unavailable'); });
  await assert.rejects(api.get('/offline'), /network unavailable/);
});

test('aborted GETs reject as AbortError and do not broadcast a maintenance event', async (t) => {
  let maintenanceEvents = 0;
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent: () => { maintenanceEvents += 1; } },
  });
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else Object.defineProperty(globalThis, 'window', { configurable: true, value: previousWindow });
  });
  t.mock.method(globalThis, 'fetch', (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  }));

  const controller = new AbortController();
  const request = api.get('/read', { signal: controller.signal });
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(maintenanceEvents, 0);
});

test('maintenance HTTP responses identify safe reads and blocked mutations for user messaging', async (t) => {
  const events = [];
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent: (event) => { events.push(event); } },
  });
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else Object.defineProperty(globalThis, 'window', { configurable: true, value: previousWindow });
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({ code: 'MAINTENANCE_MODE', message: 'Temporarily unavailable' }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  ));

  await assert.rejects(api.get('/students'), (error) => error.status === 503);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'bookshop:maintenance');
  assert.equal(events[0].detail.code, 'MAINTENANCE_MODE');
  assert.equal(events[0].detail.method, 'GET');

  await assert.rejects(api.patch('/sales/synthetic-id', { note: 'synthetic' }), (error) => error.status === 503);
  assert.equal(events.length, 2);
  assert.equal(events[1].detail.method, 'PATCH');
});

test('rapid search and company-switch scenarios cancel superseded requests and accept only current results', async (t) => {
  const started = [];
  const settled = [];
  t.mock.method(globalThis, 'fetch', (url, init) => new Promise((resolve, reject) => {
    const target = new URL(String(url), 'https://bookshop.test');
    const record = { query: target.searchParams.get('q'), company: target.searchParams.get('companyId'), signal: init.signal, isSettled: false, cancelled: false };
    started.push(record);
    const delay = record.query === 'old' || record.company === 'previous' ? 40 : 1;
    const timer = setTimeout(() => {
      record.isSettled = true;
      settled.push(record);
      resolve(new Response(JSON.stringify({ value: record.query ?? record.company }), { status: 200 }));
    }, delay);
    init.signal.addEventListener('abort', () => {
      clearTimeout(timer);
      if (!record.isSettled) record.cancelled = true;
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  }));

  let sequence = 0;
  let current = null;
  const accepted = [];
  async function issue(path) {
    const id = ++sequence;
    current?.abort();
    const controller = new AbortController();
    current = controller;
    try {
      const result = await api.get(path, { signal: controller.signal });
      if (!controller.signal.aborted && id === sequence) accepted.push(result.value);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    }
  }

  const rapid = [issue('/search?q=old&companyId=C1'), issue('/search?q=middle&companyId=C1'), issue('/search?q=current&companyId=C1')];
  await Promise.all(rapid);
  const company = [issue('/students?q=term&companyId=previous'), issue('/students?q=term&companyId=current')];
  await Promise.all(company);

  assert.equal(started.length, 5);
  assert.equal(started.filter(({ cancelled }) => cancelled).length, 3);
  assert.deepEqual(accepted, ['current', 'term']);
  assert.equal(settled.length, 2);
});

test('non-cooperative late responses are rejected by the active request sequence', async (t) => {
  const resolvers = [];
  t.mock.method(globalThis, 'fetch', () => new Promise((resolve) => resolvers.push(resolve)));
  let sequence = 0;
  const accepted = [];
  async function read(label, controller) {
    const id = ++sequence;
    const response = await api.get(`/search?q=${label}`, { signal: controller.signal });
    if (id === sequence && !controller.signal.aborted) accepted.push(label);
  }

  const oldController = new AbortController();
  const oldRequest = read('old', oldController);
  oldController.abort();
  const currentController = new AbortController();
  const currentRequest = read('current', currentController);
  resolvers[1](new Response(JSON.stringify({}), { status: 200 }));
  await currentRequest;
  resolvers[0](new Response(JSON.stringify({}), { status: 200 }));
  await oldRequest;
  assert.deepEqual(accepted, ['current']);
});

test('business mutation methods retain their one-shot behavior', async (t) => {
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests += 1;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });
  assert.deepEqual(await api.post('/sales', { amount: 1 }), { ok: true });
  assert.equal(requests, 1);

  const globalSearch = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(globalSearch, /api\.get<OrdinaryResults>[\s\S]*?\{ signal: controller\.signal \}/);
  assert.match(globalSearch, /controller\.signal\.aborted \|\| requestId !== ordinaryRequestId\.current/);
});

test('read consumers abort on cleanup and preserve request guards without touching mutation calls', async () => {
  const files = [
    '../src/pages/StudentsPage.tsx', '../src/pages/NewSalePage.tsx', '../src/pages/SalesPage.tsx',
    '../src/pages/OtherInvoicesPage.tsx', '../src/pages/OtherInvoiceCreatePage.tsx',
    '../src/pages/DashboardPage.tsx', '../src/pages/ReportsPage.tsx', '../src/pages/AuditPage.tsx',
    '../src/pages/ItemSalesSummaryPage.tsx', '../src/pages/ItemsPage.tsx', '../src/pages/StockPage.tsx',
  ];
  const sources = await Promise.all(files.map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
  for (const source of sources) assert.match(source, /controller\.abort\(\)/);
  const sales = sources[2];
  assert.match(sales, /setSales\(\[\]\)/);
  const newSale = sources[1];
  assert.match(newSale, /requestId === itemSearchRequest\.current/);
  assert.match(newSale, /requestId === studentSearchRequest\.current/);
  assert.match(newSale, /api\.post<\{ id: string; saleNumber: string \}>/);
});
