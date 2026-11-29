import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { Prisma } from '@prisma/client';
import { syncStockAlert } from '../src/modules/stock/sync-stock-alert.js';

const itemId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

interface AlertFixture {
  itemId: string;
  quantityAtAlert: number;
  thresholdAtAlert: number;
  isRead: boolean;
  resolvedAt: Date | null;
  createdAt: Date;
}

function makeTx(initialAlerts: AlertFixture[] = [], insertError?: Error) {
  const alerts = structuredClone(initialAlerts);
  const insertCalls: Array<{ sql: string; values: unknown[] }> = [];
  const tx = {
    stockAlert: {
      async updateMany({
        where,
        data,
      }: {
        where: { itemId: string; resolvedAt: null };
        data: { resolvedAt: Date };
      }) {
        let count = 0;
        for (const alert of alerts) {
          if (alert.itemId === where.itemId && alert.resolvedAt === null) {
            alert.resolvedAt = data.resolvedAt;
            count += 1;
          }
        }
        return { count };
      },
    },
    async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      const sql = strings.join('?').replace(/\s+/g, ' ').trim();
      insertCalls.push({ sql, values });
      if (insertError) throw insertError;

      const [insertItemId, quantityAtAlert, thresholdAtAlert] = values as [
        string,
        number,
        number,
      ];
      if (alerts.some((alert) => alert.itemId === insertItemId && alert.resolvedAt === null)) {
        return 0;
      }

      alerts.push({
        itemId: insertItemId,
        quantityAtAlert,
        thresholdAtAlert,
        isRead: false,
        resolvedAt: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      return 1;
    },
  };

  return { tx: tx as unknown as Prisma.TransactionClient, alerts, insertCalls };
}

test('first low-stock event inserts for below, equal, and negative quantities', async () => {
  for (const quantity of [9, 10, -3]) {
    const { tx, alerts, insertCalls } = makeTx();
    await syncStockAlert(tx, { itemId, quantity, lowStockThreshold: 10 });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].quantityAtAlert, quantity);
    assert.equal(alerts[0].thresholdAtAlert, 10);
    assert.equal(alerts[0].resolvedAt, null);
    assert.equal(insertCalls.length, 1);
  }
});

test('low-stock insertion is a parameterized partial-index conflict-safe statement', async () => {
  const { tx, insertCalls } = makeTx();
  await syncStockAlert(tx, { itemId, quantity: 4, lowStockThreshold: 7 });

  assert.equal(insertCalls.length, 1);
  assert.match(insertCalls[0].sql, /INSERT INTO public\.stock_alerts/);
  assert.match(insertCalls[0].sql, /ON CONFLICT \(item_id\) WHERE resolved_at IS NULL DO NOTHING/);
  assert.deepEqual(insertCalls[0].values, [itemId, 4, 7]);
  assert.equal(insertCalls[0].sql.includes(itemId), false);
});

test('an existing unresolved alert is left untouched by the conflict-safe insert', async () => {
  const existing: AlertFixture = {
    itemId,
    quantityAtAlert: 6,
    thresholdAtAlert: 8,
    isRead: true,
    resolvedAt: null,
    createdAt: new Date('2025-12-01T10:00:00.000Z'),
  };
  const { tx, alerts } = makeTx([existing]);
  const before = structuredClone(alerts);

  await syncStockAlert(tx, { itemId, quantity: 3, lowStockThreshold: 8 });

  assert.deepEqual(alerts, before);
});

test('resolved history does not prevent creating a new unresolved alert', async () => {
  const historical: AlertFixture = {
    itemId,
    quantityAtAlert: 2,
    thresholdAtAlert: 5,
    isRead: true,
    resolvedAt: new Date('2026-02-01T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const { tx, alerts } = makeTx([historical]);

  await syncStockAlert(tx, { itemId, quantity: 4, lowStockThreshold: 5 });

  assert.equal(alerts.length, 2);
  assert.deepEqual(alerts[0], historical);
  assert.equal(alerts[1].itemId, itemId);
  assert.equal(alerts[1].quantityAtAlert, 4);
  assert.equal(alerts[1].thresholdAtAlert, 5);
  assert.equal(alerts[1].resolvedAt, null);
  assert.equal(alerts[1].isRead, false);
});

test('replenishment resolves only the current alert and a later low cycle creates a new alert', async () => {
  const { tx, alerts } = makeTx();
  await syncStockAlert(tx, { itemId, quantity: 5, lowStockThreshold: 10 });
  const firstAlert = structuredClone(alerts[0]);

  await syncStockAlert(tx, { itemId, quantity: 11, lowStockThreshold: 10 });
  assert.ok(alerts[0].resolvedAt instanceof Date);
  assert.equal(alerts[0].isRead, firstAlert.isRead);
  assert.equal(alerts[0].quantityAtAlert, firstAlert.quantityAtAlert);
  assert.equal(alerts[0].createdAt.getTime(), firstAlert.createdAt.getTime());

  await syncStockAlert(tx, { itemId, quantity: 10, lowStockThreshold: 10 });
  assert.equal(alerts.length, 2);
  assert.ok(alerts[0].resolvedAt instanceof Date);
  assert.equal(alerts[1].resolvedAt, null);
  assert.equal(alerts[1].quantityAtAlert, 10);
});

test('unexpected database errors from the atomic insert propagate to the caller', async () => {
  const failure = new Error('unexpected database failure');
  const { tx } = makeTx([], failure);
  await assert.rejects(
    syncStockAlert(tx, { itemId, quantity: 1, lowStockThreshold: 2 }),
    (error) => error === failure,
  );
});

test('bootstrap schema and incremental migration describe one compatible partial index', async () => {
  const schema = await readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8');
  const migration = await readFile(
    new URL('../prisma/migrations/20261127181500_stock_alert_partial_unique/migration.sql', import.meta.url),
    'utf8',
  );

  assert.match(schema, /CREATE UNIQUE INDEX uq_unresolved_alert_per_item\s+ON stock_alerts \(item_id\)\s+WHERE resolved_at IS NULL/i);
  assert.doesNotMatch(schema, /CONSTRAINT uq_unresolved_alert_per_item\s+UNIQUE \(item_id\) DEFERRABLE/i);
  assert.match(migration, /BEGIN;[\s\S]*SET LOCAL lock_timeout[\s\S]*SET LOCAL statement_timeout[\s\S]*LOCK TABLE public\.stock_alerts IN ACCESS EXCLUSIVE MODE/i);
  assert.match(migration, /UNIQUE \(item_id\) DEFERRABLE INITIALLY DEFERRED/);
  assert.match(migration, /corrected_index\.predicate IS DISTINCT FROM '\(resolved_at IS NULL\)'/);
  assert.match(migration, /corrected_index\.predicate IS NOT NULL/);
  assert.match(migration, /corrected_index\.indimmediate IS DISTINCT FROM FALSE/);
  assert.match(migration, /corrected_index\.indisready IS DISTINCT FROM TRUE/);
  assert.match(migration, /corrected_index\.indimmediate IS DISTINCT FROM TRUE/);
  assert.match(migration, /DROP CONSTRAINT uq_unresolved_alert_per_item/);
  assert.match(migration, /CREATE UNIQUE INDEX uq_unresolved_alert_per_item ON public\.stock_alerts \(item_id\) WHERE resolved_at IS NULL/);
  assert.match(migration, /expected partial unique definition/);
  assert.match(migration, /duplicate unresolved alerts exist/);
  assert.match(migration, /COMMIT;/);
});

test('all stock-changing modules retain their existing synchronization call sites', async () => {
  const root = new URL('../src/modules/', import.meta.url);
  const [sales, edit, voiding, stock, invoices, invoiceInventory] = await Promise.all([
    readFile(new URL('sales/routes.ts', root), 'utf8'),
    readFile(new URL('sales/sale-edit-persistence.ts', root), 'utf8'),
    readFile(new URL('sales/sale-transactions.ts', root), 'utf8'),
    readFile(new URL('stock/routes.ts', root), 'utf8'),
    readFile(new URL('other-invoices/routes.ts', root), 'utf8'),
    readFile(new URL('other-invoices/inventory-adjustment.ts', root), 'utf8'),
  ]);

  assert.match(sales, /recordSaleStockDeduction\(tx[\s\S]*?syncStockAlert\(tx, inv\)/);
  assert.match(edit, /reconcileSaleEditInventory\([\s\S]*?syncStockAlert\(tx, inventory\)/);
  assert.match(voiding, /inventory\.updateMany\([\s\S]*?syncStockAlert\(tx, inventory\)/);
  assert.equal((stock.match(/syncStockAlert\(tx,/g) ?? []).length, 2);
  assert.equal((invoices.match(/applyOtherInvoiceInventoryAdjustment\(tx,/g) ?? []).length, 2);
  assert.match(invoices, /syncStockAlert\(tx, inventory\)/);
  assert.match(invoiceInventory, /syncStockAlert\(tx, inventory\)/);
  assert.match(stock, /prisma\.\$transaction\(async \(tx\)/);
  assert.match(invoices, /prisma\.\$transaction\(/);
});
