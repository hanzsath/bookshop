import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { SYSTEM_DEFINITION_CATALOG, validateSystemDefinitionCatalog } from '../src/installation/system-definitions.js';
import {
  planSystemInitialization,
  type InitializationEvidence,
} from '../src/installation/system-initialization-planner.js';
import {
  SystemInitializationRefused,
  verifySystemInitialization,
} from '../src/installation/system-initialization-service.js';
import { PERMISSIONS } from '../src/middleware/authorize.js';
import { COMPANY_OVERRIDEABLE_PERMISSIONS } from '../src/lib/company-permissions.js';
import { SYSTEM_ROLES } from '../src/lib/permission-management.js';

const baseline = { id: 'bookshop-prerequisite', version: 1, sha256: 'a'.repeat(64) };

function evidence(overrides: Partial<InitializationEvidence> = {}): InitializationEvidence {
  return {
    schema: {
      verified: true,
      baselineId: baseline.id,
      baselineVersion: baseline.version,
      baselineSha256: baseline.sha256,
      schemaFingerprint: 'verified-fingerprint',
      requiredObjectsComplete: true,
      unexpectedObjects: [],
    },
    migrationState: 'verified-fresh-install',
    attestation: { origin: 'fresh', status: 'verified', schemaFingerprint: 'verified-fingerprint' },
    records: {
      roles: SYSTEM_DEFINITION_CATALOG.roles.map(({ name }) => name),
      permissions: [...SYSTEM_DEFINITION_CATALOG.permissions],
      roleDefaults: [...SYSTEM_DEFINITION_CATALOG.roleDefaults],
      unexpectedRoles: [],
      unexpectedPermissions: [],
      unexpectedRoleDefaults: [],
      businessRecordCount: 0,
    },
    ...overrides,
  };
}

test('catalog is explicit, deterministic, and matches runtime authorization contracts', () => {
  assert.equal(SYSTEM_DEFINITION_CATALOG.version, 1);
  assert.equal(SYSTEM_DEFINITION_CATALOG.roles.length, 4);
  assert.equal(SYSTEM_DEFINITION_CATALOG.permissions.length, 20);
  assert.equal(SYSTEM_DEFINITION_CATALOG.roleDefaults.length, 49);
  assert.deepEqual(Object.keys(SYSTEM_DEFINITION_CATALOG).sort(), ['permissions', 'roleDefaults', 'roles', 'sha256', 'version']);
  assert.deepEqual(Object.keys(SYSTEM_DEFINITION_CATALOG.roles[0]).sort(), ['name']);
  assert.deepEqual(Object.keys(SYSTEM_DEFINITION_CATALOG.permissions[0]).sort(), [
    'action', 'isActive', 'isProtected', 'key', 'module', 'scope',
  ]);
  assert.equal(JSON.stringify(SYSTEM_DEFINITION_CATALOG).match(/"password"|"username"|"companyName"/gi), null);
  assert.deepEqual(validateSystemDefinitionCatalog(), []);
  assert.deepEqual(SYSTEM_DEFINITION_CATALOG.roles.map(({ name }) => name), [...SYSTEM_ROLES].sort());
  assert.deepEqual(
    SYSTEM_DEFINITION_CATALOG.permissions.map(({ key }) => key).sort(),
    Object.keys(PERMISSIONS).sort(),
  );
  assert.deepEqual(
    SYSTEM_DEFINITION_CATALOG.permissions.filter(({ scope }) => scope === 'company').map(({ key }) => key).sort(),
    [...COMPANY_OVERRIDEABLE_PERMISSIONS].sort(),
  );
  assert.equal(SYSTEM_DEFINITION_CATALOG.permissions.find(({ key }) => key === 'users:manage')?.isProtected, true);
  assert.equal(SYSTEM_DEFINITION_CATALOG.roleDefaults.some(({ permission }) => permission === 'users:manage'), false);
  assert.match(SYSTEM_DEFINITION_CATALOG.sha256, /^[a-f0-9]{64}$/);
});

test('verified fresh schema with migration-owned definitions produces a no-write plan', () => {
  const first = planSystemInitialization(evidence(), baseline);
  assert.equal(first.state, 'verified-fresh-installation');
  assert.equal(first.action, 'no-change');
  assert.deepEqual(first, planSystemInitialization(evidence(), baseline));
  assert.equal(planSystemInitialization(evidence({
    records: { ...evidence().records!, businessRecordCount: 2 },
  }), baseline).state, 'already-initialized');
});

test('missing schema, bad attestation, and unknown migration states fail closed', () => {
  assert.equal(planSystemInitialization(evidence({ schema: null }), baseline).action, 'refuse');
  assert.equal(planSystemInitialization(evidence({
    attestation: { origin: 'fresh', status: 'pending', schemaFingerprint: 'verified-fingerprint' },
  }), baseline).state, 'unknown-installation');
  assert.equal(planSystemInitialization(evidence({ migrationState: 'unknown' }), baseline).action, 'refuse');
});

test('legacy, partial, missing, and conflicting states are rejected without repair', () => {
  assert.equal(planSystemInitialization(evidence({
    migrationState: 'verified-legacy-installation',
    attestation: { origin: 'legacy', status: 'verified', schemaFingerprint: 'verified-fingerprint' },
  }), baseline).state, 'legacy-installation');

  const partialRecords = { ...evidence().records!, roles: ['admin'] };
  assert.equal(planSystemInitialization(evidence({ records: partialRecords }), baseline).state, 'partial-initialization');
  assert.equal(planSystemInitialization(evidence({
    records: { ...evidence().records!, unexpectedPermissions: ['custom:permission'] },
  }), baseline).state, 'conflicting-initialization');
  assert.equal(planSystemInitialization(evidence({
    records: { ...evidence().records!, businessRecordCount: 1, roles: [], permissions: [], roleDefaults: [] },
  }), baseline).state, 'conflicting-initialization');
});

test('guarded service locks and re-reads in the injected transaction and never exposes write operations', async () => {
  const events: string[] = [];
  const plan = await verifySystemInitialization({
    expectedBaseline: baseline,
    adapter: {
      async transaction(operation) {
        events.push('begin');
        try {
          const result = await operation({
            async acquireInitializationLock() { events.push('lock'); },
            async readVerifiedEvidence() { events.push('read'); return evidence(); },
          });
          events.push('commit');
          return result;
        } catch (error) {
          events.push('rollback');
          throw error;
        }
      },
    },
  });
  assert.equal(plan.action, 'no-change');
  assert.deepEqual(events, ['begin', 'lock', 'read', 'commit']);
});

test('guarded service rejects bad evidence inside transaction and propagates rollback', async () => {
  const events: string[] = [];
  await assert.rejects(() => verifySystemInitialization({
    expectedBaseline: baseline,
    adapter: {
      async transaction(operation) {
        events.push('begin');
        try {
          const result = await operation({
            async acquireInitializationLock() { events.push('lock'); },
            async readVerifiedEvidence() { events.push('read'); return evidence({ schema: null }); },
          });
          events.push('commit');
          return result;
        } catch (error) {
          events.push('rollback');
          throw error;
        }
      },
    },
  }), SystemInitializationRefused);
  assert.deepEqual(events, ['begin', 'lock', 'read', 'rollback']);
});

test('legacy seed entry points fail closed without importing Prisma or creating an administrator', async () => {
  const result = spawnSync(process.execPath, ['prisma/seed-retired.mjs'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /legacy Prisma seed is retired/i);
  assert.doesNotMatch(result.stderr, /password|username|database url/i);
  const shim = await readFile(new URL('../prisma/seed.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(shim, /PrismaClient|argon2|SATH_ADMIN_PASSWORD|upsert|connect\(/i);
  assert.match(shim, /retired/i);
});
