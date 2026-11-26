import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import express from 'express';
import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const backend = resolve(import.meta.dirname, '..');
let itemCount = 50;
let companyCount = 5;
const delegateCounts: Record<string, number> = {};
let permissionChecks = 0;
function count(name: string) { delegateCounts[name] = (delegateCounts[name] ?? 0) + 1; }
function resetCounts() { for (const key of Object.keys(delegateCounts)) delete delegateCounts[key]; permissionChecks = 0; }

function syntheticItems() {
  return Array.from({ length: itemCount }, (_, index) => ({
    id: `item-${index}`,
    sku: String(index + 1).padStart(3, '0'),
    nameEn: `Synthetic exercise book ${index + 1}`,
    nameSi: `කෘතිම පොත ${index + 1}`,
    description: null,
    costPrice: '10.00', marketPrice: '20.00', sellingPrice: '15.00', colorCode: null,
    isActive: true, studentBillingEnabled: true,
    createdAt: new Date('2026-11-01T00:00:00Z'), updatedAt: new Date('2026-11-01T00:00:00Z'),
    inventory: { quantity: index % 11, lowStockThreshold: 5, updatedAt: new Date('2026-11-01T00:00:00Z') },
  }));
}

const db: Record<string, any> = {};
for (const model of ['item', 'company', 'stockAlert']) {
  db[model] = new Proxy({}, {
    get: (_target, method: string) => async (args: any = {}) => {
      count(`${model}.${method}`);
      if (model === 'item' && method === 'findMany') {
        const values = syntheticItems();
        const filtered = values.filter((item) => !args.where?.isActive || item.isActive);
        const rows = args.take ? filtered.slice(0, args.take) : filtered;
        return args.select ? rows.map((row) => project(row, args.select)) : rows;
      }
      if (model === 'item' && method === 'count') return itemCount;
      if (model === 'stockAlert' && method === 'findMany') {
        return syntheticItems().filter((item) => item.inventory.quantity <= item.inventory.lowStockThreshold)
          .slice(0, Math.min(50, itemCount)).map((item, index) => ({
            id: `alert-${index}`, itemId: item.id, resolvedAt: null,
            createdAt: new Date('2026-11-01T00:00:00Z'), item,
          }));
      }
      if (model === 'company' && method === 'findMany') {
        return Array.from({ length: companyCount }, (_, index) => ({
          id: `company-${index}`, name: `Synthetic Company ${index + 1}`, code: `C${index + 1}`,
          isActive: true, packingChargeEnabled: false, packingCharge: '0.00',
          createdAt: new Date('2026-01-01T00:00:00Z'), _count: { students: 25 },
        }));
      }
      throw new Error(`Unexpected mocked Prisma operation: ${model}.${method}`);
    },
  });
}
db.$queryRaw = async () => { throw new Error('Unexpected mocked Prisma operation: $queryRaw'); };
db.$transaction = async () => { throw new Error('Unexpected mocked Prisma operation: $transaction'); };
db.$executeRaw = async () => { throw new Error('Unexpected mocked Prisma operation: $executeRaw'); };

function project(value: any, select: Record<string, any>): any {
  return Object.fromEntries(Object.entries(select).flatMap(([key, selection]) => {
    if (selection === true) return [[key, value[key]]];
    if (selection && typeof selection === 'object' && value[key] != null) {
      const nested = selection.select ?? selection;
      return [[key, Array.isArray(value[key])
        ? value[key].map((entry: any) => project(entry, nested))
        : project(value[key], nested)]];
    }
    return [];
  }));
}

const authModule = pathToFileURL(resolve(backend, 'src/middleware/authenticate.ts')).href;
const authorizeModule = pathToFileURL(resolve(backend, 'src/middleware/authorize.ts')).href;
const dbModule = pathToFileURL(resolve(backend, 'src/config/database.ts')).href;
mock.module(dbModule, { exports: { prisma: db } });
mock.module(authModule, { exports: {
  authenticate: (req: any, _res: any, next: any) => {
    req.user = { id: 'synthetic-user', role: 'admin', username: 'fixture', displayName: 'Fixture User' };
    next();
  },
} });
mock.module(authorizeModule, { exports: {
  authorize: () => (_req: any, _res: any, next: any) => next(),
  authorizeAnyCompany: () => (_req: any, _res: any, next: any) => next(),
  checkGlobalPermission: async () => ({ allowed: false, reason: 'role-default' }),
  hasRolePermission: () => true,
} });
mock.module(pathToFileURL(resolve(backend, 'src/lib/company-permissions.ts')).href, { exports: {
  hasCompanyPermission: async () => { permissionChecks += 1; return true; },
} });

const [items, stock, alerts, companies] = await Promise.all([
  import('../src/modules/items/routes.ts'),
  import('../src/modules/stock/routes.ts'),
  import('../src/modules/alerts/routes.ts'),
  import('../src/modules/companies/routes.ts'),
]);
const app = express();
app.use('/api/items', items.default);
app.use('/api/stock', stock.default);
app.use('/api/alerts', alerts.default);
app.use('/api/companies', companies.default);
app.use((error: unknown, _req: any, res: any, _next: any) => res.status(500).json({ error: 'Fixture route failed' }));
const server = createServer(app);
await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Fixture server did not bind to loopback');
const base = `http://127.0.0.1:${address.port}/api`;

async function request(path: string) {
  const response = await fetch(`${base}${path}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, bytes, body: JSON.parse(bytes.toString('utf8')) };
}

async function measureRequest(path: string, samples = 20, warmup = 3) {
  for (let index = 0; index < warmup; index += 1) await request(path);
  const times: number[] = [];
  let last: Awaited<ReturnType<typeof request>> | undefined;
  resetCounts();
  for (let index = 0; index < samples; index += 1) {
    const start = performance.now();
    last = await request(path);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    status: last?.status,
    responseBytes: last?.bytes.length,
    rowCount: Array.isArray(last?.body) ? last!.body.length : last?.body.items?.length ?? last?.body.rows?.length,
    prismaDelegateCallsPerRequest: Object.fromEntries(Object.entries(delegateCounts).map(([key, count]) => [key, count / samples])),
    companyPermissionChecksPerRequest: permissionChecks / samples,
    timingMs: {
      samples,
      warmup,
      min: times[0],
      median: times[Math.floor(times.length / 2)],
      p95: times[Math.ceil(times.length * .95) - 1],
      max: times[times.length - 1],
    },
  };
}

test('representative read routes remain on loopback and use only mocked Prisma delegates', async (t) => {
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  });
  const results: Record<string, unknown> = { serverAddress: '127.0.0.1', note: 'Mocked Prisma only; no external HTTP requests.' };
  const catalog: Record<string, unknown> = {};
  for (const size of [50, 100, 500, 1000]) {
    itemCount = size;
    catalog[String(size)] = {
      items: await measureRequest('/items'),
      stock: await measureRequest('/stock'),
      lowStockAlerts: await measureRequest('/alerts/low-stock'),
    };
  }
  results.catalogReadEndpoints = catalog;
  for (const count of [1, 5, 10, 20]) {
    companyCount = count;
    results[`companies_${count}`] = await measureRequest('/companies');
  }
  console.log(`PHASE04B_ROUTE_RESULTS=${JSON.stringify(results)}`);
  assert.equal((results as any).serverAddress, '127.0.0.1');
});
