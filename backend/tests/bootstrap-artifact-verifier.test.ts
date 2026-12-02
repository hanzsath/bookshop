import assert from 'node:assert/strict';
import test from 'node:test';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  verifyBootstrapArtifacts,
  type ArtifactFileSystem,
} from '../src/installation/bootstrap-artifact-verifier.js';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const realFs: ArtifactFileSystem = { realpath, lstat, readFile, readdir };

function overlay(overrides: {
  read?: (path: string) => Promise<Uint8Array | null>;
  entries?: (path: string) => Promise<string[] | null>;
  symlink?: (path: string) => boolean;
}): ArtifactFileSystem {
  return {
    realpath,
    async lstat(path) {
      const actual = await lstat(path);
      if (overrides.symlink?.(path)) return { isSymbolicLink: () => true, isFile: () => actual.isFile(), isDirectory: () => actual.isDirectory() };
      return actual;
    },
    async readFile(path) { return (await overrides.read?.(path)) ?? readFile(path); },
    async readdir(path) { return (await overrides.entries?.(path)) ?? readdir(path); },
  };
}

test('repository artifacts match the pinned manifest, baseline and ordered migration inventory', async () => {
  const result = await verifyBootstrapArtifacts(repositoryRoot, realFs);
  assert.equal(result.status, 'verified');
  assert.equal(result.baseline.id, 'bookshop-prerequisite-v1');
  assert.equal(result.historicalMigrations.length, 13);
  assert.equal(result.forwardMigrations.length, 3);
  assert.deepEqual(result.historicalMigrations.map(({ name }) => name), [...result.historicalMigrations.map(({ name }) => name)].sort());
});

test('relative repository roots are rejected without resolving through the process working directory', async () => {
  const result = await verifyBootstrapArtifacts('.', realFs);
  assert.equal(result.status, 'rejected');
  assert.equal(result.reasonCode, 'repository-root-must-be-absolute');
});

test('modified manifest and baseline artifacts fail closed', async () => {
  const changedManifest = overlay({
    read: async (path) => path.endsWith('/database/fresh-install/manifest.json')
      ? new TextEncoder().encode('{"baselineSha256":"changed"}') : null,
  });
  assert.equal((await verifyBootstrapArtifacts(repositoryRoot, changedManifest)).reasonCode, 'manifest-checksum-mismatch');

  const changedBaseline = overlay({
    read: async (path) => path.endsWith('/database/fresh-install/0001-prerequisite-schema.sql')
      ? new TextEncoder().encode('synthetic modified baseline') : null,
  });
  assert.equal((await verifyBootstrapArtifacts(repositoryRoot, changedBaseline)).reasonCode, 'baseline-checksum-mismatch');
});

test('modified migration and unexpected migration entries fail closed', async () => {
  const changedMigration = overlay({
    read: async (path) => path.endsWith('/20261108130000_company_permissions/migration.sql')
      ? new TextEncoder().encode('synthetic changed migration') : null,
  });
  assert.equal((await verifyBootstrapArtifacts(repositoryRoot, changedMigration)).reasonCode, 'migration-checksum-mismatch');

  const extraMigration = overlay({
    entries: async (path) => path.endsWith('/backend/prisma/migrations')
      ? [...await readdir(path), 'unexpected_migration'] : null,
  });
  assert.equal((await verifyBootstrapArtifacts(repositoryRoot, extraMigration)).reasonCode, 'migration-inventory-mismatch');
});

test('symlinked artifacts are rejected even when the target bytes match', async () => {
  const symlinkedBaseline = overlay({
    symlink: (path) => path.endsWith('/database/fresh-install/0001-prerequisite-schema.sql'),
  });
  assert.equal((await verifyBootstrapArtifacts(repositoryRoot, symlinkedBaseline)).reasonCode, 'artifact-file-invalid');
});
