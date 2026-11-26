import assert from 'node:assert/strict';
import test, { after, mock } from 'node:test';
import express from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const backend = resolve(import.meta.dirname, '..');
const db: Record<string, (...args: any[]) => any> = {};
const calls: Array<{ model: string; args: any }> = [];
const dbModule = pathToFileURL(resolve(backend, 'src/config/database.ts')).href;
const authModule = pathToFileURL(resolve(backend, 'src/middleware/authenticate.ts')).href;
const authorizeModule = pathToFileURL(resolve(backend, 'src/middleware/authorize.ts')).href;

mock.module(dbModule, { exports: { prisma: {
  item: { findMany: (...args: any[]) => db.itemFindMany(...args) },
  stockAlert: { findMany: (...args: any[]) => db.alertFindMany(...args) },
} } });
mock.module(authModule, { exports: {
  authenticate: (_req: any, _res: any, next: any) => next(),
} });
mock.module(authorizeModule, { exports: {
  authorize: () => (_req: any, _res: any, next: any) => next(),
  authorizeAnyCompany: () => (_req: any, _res: any, next: any) => next(),
} });

const alertsRoute = await import('../src/modules/alerts/routes.ts');
const app = express();
app.use('/api/alerts', alertsRoute.default);
app.use((error: unknown, _req: any, res: any, _next: any) => {
  res.status(500).json({ error: error instanceof Error ? error.message : 'Route error' });
});
const server = createServer(app);
await new Promise<void>((listen) => server.listen(0, '127.0.0.1', listen));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Mock route server did not bind');
const endpoint = `http://127.0.0.1:${address.port}/api/alerts/low-stock`;
after(async () => {
  server.closeAllConnections();
  await new Promise<void>((close, reject) => server.close((error) => error ? reject(error) : close()));
});

let catalogue: any[] = [];
let unresolvedAlerts: any[] = [];
function configureMocks() {
  calls.length = 0;
  db.itemFindMany = async (args: any) => {
    calls.push({ model: 'item.findMany', args });
    return catalogue;
  };
  db.alertFindMany = async (args: any) => {
    calls.push({ model: 'stockAlert.findMany', args });
    const lowIds = args.where.itemId.in as string[];
    return unresolvedAlerts
      .filter((alert) => alert.resolvedAt === null && lowIds.includes(alert.itemId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(({ id, itemId, createdAt }) => ({ id, itemId, createdAt }));
  };
}

async function getResponse() {
  const response = await fetch(endpoint);
  return { status: response.status, body: await response.json() as any };
}

function previousBehavior(items: any[], alerts: any[]) {
  const lowItems = items.map((item) => {
    const quantity = item.inventory?.quantity ?? 0;
    const threshold = item.inventory?.lowStockThreshold ?? 10;
    return {
      itemId: item.id,
      sku: item.sku,
      nameEn: item.nameEn,
      nameSi: item.nameSi,
      quantity,
      threshold,
      restoreQty: Math.max(0, threshold - quantity),
      isLow: quantity <= threshold,
      isOut: quantity <= 0,
    };
  }).filter((item) => item.isLow).sort((a, b) => {
    if (a.isOut !== b.isOut) return a.isOut ? -1 : 1;
    return b.restoreQty - a.restoreQty;
  });
  const alertByItem = new Map<string, any>();
  for (const alert of [...alerts]
    .filter((item) => item.resolvedAt === null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) {
    if (!alertByItem.has(alert.itemId)) alertByItem.set(alert.itemId, alert);
  }
  return {
    items: lowItems.map((item) => {
      const alert = alertByItem.get(item.itemId);
      return { ...item, alertId: alert?.id ?? null, alertedAt: alert?.createdAt.toISOString() ?? null };
    }),
    count: lowItems.length,
  };
}

test('low-stock response matches previous behavior and reads only latest relevant alert fields', async () => {
  const now = new Date('2026-11-26T04:00:00.000Z');
  catalogue = [
    { id: 'low-a', sku: '01', nameEn: 'Out of stock', nameSi: 'අ', inventory: { quantity: 0, lowStockThreshold: 5 } },
    { id: 'low-b', sku: '02', nameEn: 'Low stock', nameSi: 'ආ', inventory: { quantity: 4, lowStockThreshold: 5 } },
    { id: 'normal', sku: '03', nameEn: 'Available', nameSi: 'ඇ', inventory: { quantity: 8, lowStockThreshold: 5 } },
    { id: 'missing-inventory', sku: '04', nameEn: 'Missing inventory', nameSi: 'ඈ', inventory: null },
  ];
  unresolvedAlerts = [
    { id: 'older-a', itemId: 'low-a', resolvedAt: null, createdAt: new Date(now.getTime() - 60_000), isRead: false, internalNote: 'omit' },
    { id: 'latest-a', itemId: 'low-a', resolvedAt: null, createdAt: now, isRead: true, internalNote: 'omit' },
    { id: 'latest-b', itemId: 'low-b', resolvedAt: null, createdAt: new Date(now.getTime() - 30_000), isRead: false, internalNote: 'omit' },
    { id: 'unrelated', itemId: 'normal', resolvedAt: null, createdAt: new Date(now.getTime() + 10_000), isRead: false, internalNote: 'omit' },
    { id: 'resolved', itemId: 'low-a', resolvedAt: now, createdAt: new Date(now.getTime() + 20_000), isRead: false, internalNote: 'omit' },
  ];
  configureMocks();

  const response = await getResponse();
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, previousBehavior(catalogue, unresolvedAlerts));
  assert.deepEqual(calls.map((call) => call.model), ['item.findMany', 'stockAlert.findMany']);
  assert.deepEqual(calls[1].args.where, {
    resolvedAt: null,
    itemId: { in: ['missing-inventory', 'low-a', 'low-b'] },
  });
  assert.deepEqual(calls[1].args.select, { id: true, itemId: true, createdAt: true });
  const itemA = response.body.items.find((item: any) => item.itemId === 'low-a');
  assert.equal(itemA.alertId, 'latest-a');
  assert.equal(itemA.isOut, true);
  assert.equal(response.body.items.some((item: any) => item.itemId === 'normal'), false);
});

test('empty low-stock result skips the alert query', async () => {
  catalogue = [
    { id: 'normal', sku: '01', nameEn: 'Available', nameSi: 'අ', inventory: { quantity: 6, lowStockThreshold: 5 } },
  ];
  unresolvedAlerts = [{ id: 'irrelevant', itemId: 'normal', resolvedAt: null, createdAt: new Date() }];
  configureMocks();

  const response = await getResponse();
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { items: [], count: 0 });
  assert.deepEqual(calls.map((call) => call.model), ['item.findMany']);
});
