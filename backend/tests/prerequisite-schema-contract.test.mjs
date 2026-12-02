import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFile(join(root, path), 'utf8');
const sha256 = (contents) => createHash('sha256').update(contents).digest('hex');
const manifest = JSON.parse(await read('database/fresh-install/manifest.json'));
const baseline = await read('database/fresh-install/0001-prerequisite-schema.sql');
const colorMigration = await read(
  'backend/prisma/migrations/20261202100000_item_color_forward_reconciliation/migration.sql',
);
const preferencesMigration = await read(
  'backend/prisma/migrations/20261202110000_user_preferences_forward_reconciliation/migration.sql',
);
const attestationMigration = await read(
  'backend/prisma/migrations/20261202120000_installation_attestation_reconciliation/migration.sql',
);

test('baseline identity and checksum match the parameterized fresh marker contract', async () => {
  assert.equal(manifest.baselineId, 'bookshop-prerequisite-v1');
  assert.equal(manifest.baselineVersion, 1);
  assert.equal(manifest.sha256Algorithm, 'SHA-256');
  assert.equal(manifest.postgresqlTarget, 16);
  assert.equal(manifest.baselineSha256, sha256(baseline));
  assert.match(baseline, /immediately before Prisma migration 20261108130000_company_permissions/);
  assert.match(await read('database/fresh-install/record-prerequisite-attestation.sql'), /\$1::VARCHAR\(80\).*\$2::INTEGER.*\$3::VARCHAR\(64\)/s);
  assert.match(attestationMigration, new RegExp(manifest.baselineSha256));
});

test('all 13 historical migrations remain byte-for-byte equal to the pinned source checksums', async () => {
  assert.equal(manifest.historicalPrismaMigrations.length, 13);
  for (const migration of manifest.historicalPrismaMigrations) {
    assert.equal(sha256(await read(migration.file)), migration.sha256, migration.name);
  }
});

test('historical and forward migration names are strictly ordered and checksummed', async () => {
  const all = [
    ...manifest.historicalPrismaMigrations,
    ...manifest.forwardReconciliationMigrations,
  ];
  assert.equal(manifest.forwardReconciliationMigrations.length, 3);
  assert.deepEqual(all.map(({ name }) => name), [...all.map(({ name }) => name)].sort());
  for (const migration of manifest.forwardReconciliationMigrations) {
    assert.equal(sha256(await read(migration.file)), migration.sha256, migration.name);
  }
});

test('baseline plus the preserved and forward migrations cover the declared final table inventory', async () => {
  const sources = [baseline];
  for (const migration of [
    ...manifest.historicalPrismaMigrations,
    ...manifest.forwardReconciliationMigrations,
  ]) sources.push(await read(migration.file));

  const createdTables = new Set();
  for (const source of sources) {
    for (const match of source.matchAll(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi)) {
      createdTables.add(match[1]);
    }
  }
  assert.deepEqual([...createdTables].sort(), [...manifest.expectedFinalTables].sort());
});

test('prerequisite contains base objects and excludes schema introduced by historical migrations', () => {
  for (const objectName of manifest.requiredPrerequisiteObjects) {
    if (objectName === 'pgcrypto') assert.match(baseline, /CREATE EXTENSION IF NOT EXISTS pgcrypto/);
    else assert.match(baseline, new RegExp(`CREATE TABLE (?:public\\.)?${objectName}\\s*\\(`));
  }

  for (const laterColumn of [
    'barcode VARCHAR(100)',
    'nic VARCHAR(12)',
    'garment_days SMALLINT',
    'market_price_snapshot DECIMAL',
    'business_bank_account_number VARCHAR',
    'color_code VARCHAR(7)',
  ]) {
    assert.equal(baseline.includes(laterColumn), false, laterColumn);
  }
  const saleItemsDefinition = baseline.match(/CREATE TABLE sale_items \(([\s\S]*?)\n\);/)?.[1] ?? '';
  assert.notEqual(saleItemsDefinition, '');
  assert.doesNotMatch(saleItemsDefinition, /sku_snapshot/);
  assert.doesNotMatch(baseline, /CREATE TABLE\s+(user_companies|permission_definitions|role_permission_defaults|user_permission_assignments|user_preferences)\b/i);
});

test('prerequisite preserves historical stock, salary, barcode and tenant contracts', () => {
  assert.match(baseline, /reason IN \('opening_stock', 'purchase', 'return', 'sale', 'void_reversal', 'adjustment'\)/);
  assert.doesNotMatch(baseline, /reason IN \([^)]*(sale_edit|other_invoice_edit)/);
  assert.match(baseline, /UNIQUE \(item_id\) DEFERRABLE INITIALLY DEFERRED/);
  assert.doesNotMatch(baseline, /CREATE UNIQUE INDEX uq_unresolved_alert_per_item/);
  assert.match(baseline, /GENERATED ALWAYS AS \([\s\S]*?full_days[\s\S]*?half_days[\s\S]*?bonus[\s\S]*?\) STORED/);
  assert.doesNotMatch(baseline, /garment_days/);
  assert.match(baseline, /FOREIGN KEY \(company_id, student_id\) REFERENCES students \(company_id, id\)/);
  assert.doesNotMatch(baseline, /FOREIGN KEY \(company_id\) REFERENCES companies/);
  assert.match(baseline, /INSERT INTO roles \(name\)[\s\S]*VALUES \('superadmin'\), \('admin'\), \('user'\), \('viewer'\)/);
  assert.equal((baseline.match(/\bINSERT\s+INTO\b/gi) ?? []).length, 1);
});

test('preserved migrations produce the required final stock, barcode, salary, snapshot and alert contracts', async () => {
  const saleEditReason = await read('backend/prisma/migrations/20261114130000_allow_sale_edit_stock_movement/migration.sql');
  const otherInvoiceReason = await read('backend/prisma/migrations/20261116063500_other_invoice_edit_stock_movement/migration.sql');
  const addBarcode = await read('backend/prisma/migrations/20261114160000_student_barcode/migration.sql');
  const removeBarcodeUnique = await read('backend/prisma/migrations/20261119120000_allow_duplicate_student_barcodes/migration.sql');
  const salary = await read('backend/prisma/migrations/20261114210000_employee_nic_garment_salary/migration.sql');
  const skuSnapshot = await read('backend/prisma/migrations/20261120130000_sale_item_sku_snapshots/migration.sql');
  const alerts = await read('backend/prisma/migrations/20261127181500_stock_alert_partial_unique/migration.sql');

  assert.match(saleEditReason, /sale_edit/);
  assert.match(otherInvoiceReason, /other_invoice_edit/);
  assert.match(addBarcode, /ADD COLUMN barcode VARCHAR\(100\)/);
  assert.match(addBarcode, /ADD CONSTRAINT uq_student_barcode_per_company/);
  assert.match(removeBarcodeUnique, /DROP CONSTRAINT uq_student_barcode_per_company/);
  assert.match(salary, /garment_days::numeric \* garment_day_rate/);
  assert.match(skuSnapshot, /ADD COLUMN sku_snapshot VARCHAR\(60\)/);
  assert.match(skuSnapshot, /SET sku_snapshot = item\.sku/);
  assert.match(skuSnapshot, /ALTER COLUMN sku_snapshot SET NOT NULL/);
  assert.match(alerts, /WHERE resolved_at IS NULL/);
  assert.match(alerts, /CREATE UNIQUE INDEX uq_unresolved_alert_per_item/);
});

test('item colour migration adds or accepts only nullable VARCHAR(7) without a default', () => {
  assert.match(colorMigration, /ADD COLUMN color_code VARCHAR\(7\)/);
  assert.match(colorMigration, /atttypmod <> 11/);
  assert.match(colorMigration, /attnotnull IS DISTINCT FROM FALSE/);
  assert.match(colorMigration, /color_default IS NOT NULL/);
  assert.doesNotMatch(colorMigration, /UPDATE\s+public\.items/i);
  assert.doesNotMatch(colorMigration, /DROP\s+COLUMN/i);
});

test('user preferences migration validates exact columns and cascading key without rewriting rows', async () => {
  assert.match(preferencesMigration, /value JSONB NOT NULL DEFAULT '\{\}'::jsonb/);
  assert.match(preferencesMigration, /updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP/);
  assert.match(preferencesMigration, /confdeltype = 'c'/);
  assert.match(preferencesMigration, /user_id_default IS NOT NULL/);
  assert.match(preferencesMigration, /column_count <> 3/);
  assert.match(preferencesMigration, /value_default IS DISTINCT FROM '''\{\}''::jsonb/);
  assert.match(preferencesMigration, /updated_at_default IS DISTINCT FROM 'CURRENT_TIMESTAMP'/);
  const prismaSchema = await read('backend/prisma/schema.prisma');
  const preferenceModel = prismaSchema.match(/model UserPreference \{([\s\S]*?)\n\}/)?.[1] ?? '';
  assert.match(preferenceModel, /updatedAt DateTime @default\(now\(\)\) @updatedAt/);
  assert.doesNotMatch(preferencesMigration, /\b(UPDATE|DELETE|TRUNCATE)\s+public\.user_preferences/i);
  assert.doesNotMatch(preferencesMigration, /DROP\s+TABLE/i);
});

test('attestation stores installation metadata separately and never fabricates Prisma history', () => {
  assert.match(baseline, /CREATE TABLE public\.installation_attestations/);
  assert.match(attestationMigration, /origin VARCHAR\(12\)/);
  assert.match(attestationMigration, /origin\s*=\s*'legacy'/);
  assert.match(attestationMigration, /baseline_sha256 <> '[0-9a-f]{64}'/);
  assert.doesNotMatch(attestationMigration, /_prisma_migrations/i);
  assert.doesNotMatch(attestationMigration, /migrate resolve|INSERT\s+INTO\s+.*_prisma_migrations/i);
  assert.match(baseline, /No API startup path executes this schema/);
});

test('source artifacts contain no destructive reset operations or credentials', () => {
  const sources = [baseline, colorMigration, preferencesMigration, attestationMigration];
  for (const source of sources) {
    assert.doesNotMatch(source, /\bDROP\s+DATABASE\b|\bDROP\s+SCHEMA\b|\bTRUNCATE\b/i);
    assert.doesNotMatch(source, /(?:password|secret|token)\s*[:=]\s*['"][^'"]{8,}/i);
  }
  assert.doesNotMatch(baseline, /INSERT\s+INTO\s+(companies|users|students|items|employees|sales|other_invoices)\b/i);
});
