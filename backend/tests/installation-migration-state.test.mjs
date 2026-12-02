import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMigrationState,
  HISTORICAL_PRISMA_MIGRATIONS,
} from './installation-migration-state.mjs';

const manifest = {
  baselineId: 'prerequisite-v1',
  baselineSha256: 'synthetic-sha256-prerequisite-v1',
  migrationChecksums: Object.fromEntries(
    HISTORICAL_PRISMA_MIGRATIONS.map((name) => [name, `synthetic-checksum-${name}`]),
  ),
  fingerprints: {
    prerequisite: 'synthetic-fingerprint-prerequisite',
    current: 'synthetic-fingerprint-current',
    legacyCandidates: [
      'synthetic-fingerprint-legacy-no-manual-sql',
      'synthetic-fingerprint-legacy-item-color',
      'synthetic-fingerprint-legacy-user-preferences',
      'synthetic-fingerprint-legacy-current',
    ],
  },
};

const empty = () => ({
  objects: [],
  migrationHistory: [],
  baselineMarker: null,
  schemaFingerprint: 'synthetic-empty',
  missingRequiredObjects: [],
  unexpectedObjects: [],
});

const appliedHistory = () => HISTORICAL_PRISMA_MIGRATIONS.map((name) => ({
  name,
  state: 'applied',
  checksum: manifest.migrationChecksums[name],
}));

test('classifies a truly empty target and separates its fresh-install plan', () => {
  const result = classifyMigrationState(empty(), manifest);
  assert.equal(result.status, 'empty');
  assert.equal(result.plan, 'fresh-install');
  assert.deepEqual(result.steps, [
    'apply-verified-prerequisite-baseline',
    'apply-historical-prisma-migrations',
  ]);
});

test('recognizes only a checksum-matching prerequisite baseline as resumable fresh setup', () => {
  const snapshot = {
    ...empty(),
    objects: ['synthetic:table-set'],
    schemaFingerprint: manifest.fingerprints.prerequisite,
    baselineMarker: {
      baselineId: manifest.baselineId,
      sha256: manifest.baselineSha256,
      origin: 'fresh',
    },
  };
  const result = classifyMigrationState(snapshot, manifest);
  assert.equal(result.status, 'fresh-baseline-applied');
  assert.deepEqual(result.steps, ['apply-historical-prisma-migrations']);
});

test('requires completed forward reconciliation before recognizing a fresh install as current', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:complete-catalog'],
    migrationHistory: appliedHistory(),
    schemaFingerprint: manifest.fingerprints.current,
    baselineMarker: {
      baselineId: manifest.baselineId,
      sha256: manifest.baselineSha256,
      origin: 'fresh',
    },
    manualSql: { itemColor: 'verified', userPreferences: 'verified' },
    reconciliationState: 'complete',
  }, manifest);
  assert.equal(result.status, 'verified-fresh-install');
  assert.equal(result.plan, 'future-upgrade-only');
});

test('classifies a complete existing Prisma installation as an upgrade, not a fresh install', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:complete-catalog'],
    migrationHistory: appliedHistory(),
    schemaFingerprint: 'synthetic-fingerprint-legacy-current',
    manualSql: { itemColor: 'verified', userPreferences: 'verified' },
  }, manifest);
  assert.equal(result.status, 'verified-legacy-installation');
  assert.equal(result.plan, 'legacy-upgrade');
  assert.deepEqual(result.steps, ['forward-attest-legacy-schema']);
});

test('recognizes a legacy attestation only when it matches the exact catalog fingerprint', () => {
  const fingerprint = 'synthetic-fingerprint-legacy-current';
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:complete-catalog'],
    migrationHistory: appliedHistory(),
    schemaFingerprint: fingerprint,
    baselineMarker: {
      baselineId: null,
      sha256: null,
      origin: 'legacy',
      schemaFingerprint: fingerprint,
    },
    manualSql: { itemColor: 'verified', userPreferences: 'verified' },
    reconciliationState: 'complete',
  }, manifest);
  assert.equal(result.status, 'verified-legacy-installation');
  assert.equal(result.plan, 'future-upgrade-only');
});

test('detects partial initialization and refuses to continue automatically', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:some-tables'],
    migrationHistory: appliedHistory().slice(0, 4),
    schemaFingerprint: 'synthetic-partial',
  }, manifest);
  assert.equal(result.status, 'partial');
  assert.equal(result.plan, 'refuse');
});

test('refuses inventories with missing required objects', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:tables'],
    missingRequiredObjects: ['constraint:stock-alert-unresolved-unique'],
  }, manifest);
  assert.equal(result.status, 'unknown');
  assert.equal(result.reason, 'required-schema-objects-missing');
});

test('refuses unexpected schema objects', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:tables'],
    unexpectedObjects: ['public.unreviewed_table'],
  }, manifest);
  assert.equal(result.status, 'unknown');
  assert.equal(result.reason, 'unexpected-schema-objects');
});

test('rejects unknown, duplicate, failed, and out-of-order migration records', () => {
  const base = appliedHistory();
  for (const migrationHistory of [
    [...base.slice(0, 12), { name: 'future-unknown', state: 'applied' }],
    [...base, base[0]],
    [...base.slice(0, 12), { ...base[12], state: 'failed' }],
    [base[1], base[0], ...base.slice(2)],
    [...base.slice(0, 12), { ...base[12], checksum: 'tampered-checksum' }],
  ]) {
    const result = classifyMigrationState({
      ...empty(),
      objects: ['synthetic:tables'],
      migrationHistory,
      schemaFingerprint: 'synthetic-fingerprint-legacy-current',
      manualSql: { itemColor: 'verified', userPreferences: 'verified' },
    }, manifest);
    assert.equal(result.status, 'inconsistent');
    assert.equal(result.plan, 'refuse');
  }
});

test('detects missing manual SQL changes and proposes forward reconciliation only', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:complete-core-catalog'],
    migrationHistory: appliedHistory(),
    schemaFingerprint: 'synthetic-fingerprint-legacy-no-manual-sql',
    manualSql: { itemColor: 'missing', userPreferences: 'missing' },
  }, manifest);
  assert.equal(result.status, 'legacy-needs-forward-reconciliation');
  assert.equal(result.plan, 'legacy-upgrade');
  assert.deepEqual(result.steps, [
    'forward-reconcile-item-color',
    'forward-reconcile-user-preferences',
    'forward-attest-legacy-schema',
  ]);
});

test('refuses a manual SQL object whose shape cannot be verified', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:complete-core-catalog'],
    migrationHistory: appliedHistory(),
    schemaFingerprint: 'synthetic-fingerprint-legacy-item-color',
    manualSql: { itemColor: 'incompatible', userPreferences: 'verified' },
  }, manifest);
  assert.equal(result.status, 'unknown');
  assert.equal(result.reason, 'manual-sql-shape-not-verified');
  assert.equal(result.plan, 'refuse');
});

test('refuses unknown schema states and mismatched bootstrap checksums', () => {
  const unknown = classifyMigrationState({
    ...empty(), objects: ['synthetic:tables'], schemaFingerprint: 'unreviewed',
  }, manifest);
  assert.equal(unknown.plan, 'refuse');

  const mismatch = classifyMigrationState({
    ...empty(),
    objects: ['synthetic:tables'],
    schemaFingerprint: manifest.fingerprints.prerequisite,
    baselineMarker: { baselineId: manifest.baselineId, sha256: 'wrong', origin: 'fresh' },
  }, manifest);
  assert.equal(mismatch.status, 'unknown');
  assert.equal(mismatch.reason, 'baseline-marker-mismatch');
});

test('does not trust an inventory based only on table presence', () => {
  const result = classifyMigrationState({
    ...empty(),
    objects: ['companies', 'users', 'sales'],
    schemaFingerprint: 'table-names-only',
  }, manifest);
  assert.equal(result.status, 'unknown');
  assert.equal(result.plan, 'refuse');
});
