import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { SYSTEM_DEFINITION_CATALOG } from './system-definitions.js';
import type { ArtifactVerification } from './bootstrap-orchestrator.js';

const MANIFEST_PATH = 'database/fresh-install/manifest.json';
const MANIFEST_SHA256 = '710676ac4eec84adf2ccf5cf3b894acbafe424727393479795a183a4926eafca';
const BASELINE_PATH = 'database/fresh-install/0001-prerequisite-schema.sql';
const ATTESTATION_TEMPLATE_PATH = 'database/fresh-install/record-prerequisite-attestation.sql';
const ATTESTATION_TEMPLATE_SHA256 = 'c4ef876c943c7024fa5fb48af3d1a9d8ba7f1c2f34644eef38510b9228840098';
const MIGRATIONS_DIRECTORY = 'backend/prisma/migrations';
const MIGRATION_LOCK = 'migration_lock.toml';
const MIGRATION_LOCK_SHA256 = '1db17a8d051aa136110736752c5e1f8b7ed92b6ea8e803112fbbe2497047c210';

interface ManifestMigration {
  name: string;
  file: string;
  sha256: string;
}

interface InstallationManifest {
  baselineId: string;
  baselineVersion: number;
  sha256Algorithm: string;
  baselineFile: string;
  baselineSha256: string;
  postgresqlTarget: number;
  historicalPrismaMigrations: ManifestMigration[];
  forwardReconciliationMigrations: ManifestMigration[];
}

export interface ArtifactFileSystem {
  realpath(path: string): Promise<string>;
  lstat(path: string): Promise<{ isSymbolicLink(): boolean; isFile(): boolean; isDirectory(): boolean }>;
  readFile(path: string): Promise<Uint8Array>;
  readdir(path: string): Promise<string[]>;
}

const nodeFileSystem: ArtifactFileSystem = { realpath, lstat, readFile, readdir };

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function within(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`));
}

function validManifest(value: unknown): value is InstallationManifest {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as Partial<InstallationManifest>;
  const validMigrations = (items: unknown): items is ManifestMigration[] => Array.isArray(items) && items.every((entry) =>
    !!entry && typeof entry === 'object' && typeof (entry as ManifestMigration).name === 'string' &&
    typeof (entry as ManifestMigration).file === 'string' && /^[a-f0-9]{64}$/.test((entry as ManifestMigration).sha256));
  return manifest.baselineId === 'bookshop-prerequisite-v1' && manifest.baselineVersion === 1 &&
    manifest.sha256Algorithm === 'SHA-256' && manifest.baselineFile === '0001-prerequisite-schema.sql' &&
    manifest.baselineSha256 === 'dbad3c08537aec56733261de6dc3d956bc06dda08864779d6a693acc967c7d86' &&
    manifest.postgresqlTarget === 16 && validMigrations(manifest.historicalPrismaMigrations) &&
    manifest.historicalPrismaMigrations.length === 13 &&
    validMigrations(manifest.forwardReconciliationMigrations) &&
    manifest.forwardReconciliationMigrations.length === 3;
}

async function safeFile(root: string, relativePath: string, fs: ArtifactFileSystem): Promise<Uint8Array> {
  if (isAbsolute(relativePath) || relativePath.split(/[\\/]/).some((part) => part === '..' || part === '')) {
    throw new Error('artifact-path-invalid');
  }
  const absolute = resolve(root, relativePath);
  if (!within(root, absolute)) throw new Error('artifact-path-invalid');
  const actual = await fs.realpath(absolute);
  if (!within(root, actual)) throw new Error('artifact-path-invalid');
  const entry = await fs.lstat(absolute);
  if (entry.isSymbolicLink() || !entry.isFile()) throw new Error('artifact-file-invalid');
  return fs.readFile(absolute);
}

/** Reads only fixed repository artifacts; no database or process execution is involved. */
export async function verifyBootstrapArtifacts(
  repositoryRoot: string,
  fs: ArtifactFileSystem = nodeFileSystem,
): Promise<ArtifactVerification> {
  try {
    if (!isAbsolute(repositoryRoot)) return { status: 'rejected', baseline: { id: '', version: 0, sha256: '' }, historicalMigrations: [], forwardMigrations: [], systemCatalog: { version: 0, sha256: '' }, reasonCode: 'repository-root-must-be-absolute' };
    const root = await fs.realpath(repositoryRoot);
    const rootEntry = await fs.lstat(root);
    if (!rootEntry.isDirectory() || rootEntry.isSymbolicLink()) throw new Error('repository-root-invalid');

    const manifestBytes = await safeFile(root, MANIFEST_PATH, fs);
    if (sha256(manifestBytes) !== MANIFEST_SHA256) throw new Error('manifest-checksum-mismatch');
    const parsed: unknown = JSON.parse(new TextDecoder().decode(manifestBytes));
    if (!validManifest(parsed)) throw new Error('manifest-contract-invalid');
    const manifest = parsed;

    const installationDirectory = resolve(root, 'database/fresh-install');
    const installationRealPath = await fs.realpath(installationDirectory);
    const installationEntry = await fs.lstat(installationDirectory);
    if (!within(root, installationRealPath) || installationEntry.isSymbolicLink() || !installationEntry.isDirectory()) {
      throw new Error('installation-artifact-directory-invalid');
    }
    const installationFiles = (await fs.readdir(installationDirectory)).sort();
    if (JSON.stringify(installationFiles) !== JSON.stringify([
      '0001-prerequisite-schema.sql', 'manifest.json', 'record-prerequisite-attestation.sql',
    ])) throw new Error('installation-artifact-inventory-mismatch');

    const baselineBytes = await safeFile(root, BASELINE_PATH, fs);
    if (sha256(baselineBytes) !== manifest.baselineSha256) throw new Error('baseline-checksum-mismatch');
    const attestationBytes = await safeFile(root, ATTESTATION_TEMPLATE_PATH, fs);
    if (sha256(attestationBytes) !== ATTESTATION_TEMPLATE_SHA256) throw new Error('attestation-template-checksum-mismatch');

    const migrationsRoot = resolve(root, MIGRATIONS_DIRECTORY);
    const migrationsRealPath = await fs.realpath(migrationsRoot);
    const migrationsEntry = await fs.lstat(migrationsRoot);
    if (!within(root, migrationsRealPath) || migrationsEntry.isSymbolicLink() || !migrationsEntry.isDirectory()) throw new Error('migration-directory-invalid');
    const expectedNames = [...manifest.historicalPrismaMigrations, ...manifest.forwardReconciliationMigrations].map(({ name }) => name);
    if (new Set(expectedNames).size !== expectedNames.length) throw new Error('migration-name-duplicate');
    const entries = (await fs.readdir(migrationsRoot)).sort();
    const expectedEntries = [...expectedNames, MIGRATION_LOCK].sort();
    if (JSON.stringify(entries) !== JSON.stringify(expectedEntries)) throw new Error('migration-inventory-mismatch');

    const verifyMigrations = async (migrations: ManifestMigration[]) => Promise.all(migrations.map(async (migration) => {
      const expectedPath = `${MIGRATIONS_DIRECTORY}/${migration.name}/migration.sql`;
      if (migration.file !== expectedPath || !/^\d{14}_[a-z0-9_]+$/.test(migration.name)) {
        throw new Error('migration-path-contract-invalid');
      }
      const directory = resolve(root, MIGRATIONS_DIRECTORY, migration.name);
      const directoryEntry = await fs.lstat(directory);
      if (directoryEntry.isSymbolicLink() || !directoryEntry.isDirectory()) throw new Error('migration-directory-invalid');
      const files = await fs.readdir(directory);
      if (files.length !== 1 || files[0] !== 'migration.sql') throw new Error('migration-file-inventory-mismatch');
      const bytes = await safeFile(root, expectedPath, fs);
      if (sha256(bytes) !== migration.sha256) throw new Error('migration-checksum-mismatch');
      return { name: migration.name, sha256: migration.sha256 };
    }));

    const historicalMigrations = await verifyMigrations(manifest.historicalPrismaMigrations);
    const forwardMigrations = await verifyMigrations(manifest.forwardReconciliationMigrations);
    const lockBytes = await safeFile(root, `${MIGRATIONS_DIRECTORY}/${MIGRATION_LOCK}`, fs);
    if (sha256(lockBytes) !== MIGRATION_LOCK_SHA256 || new TextDecoder().decode(lockBytes).trim() !== 'provider = "postgresql"') {
      throw new Error('migration-provider-mismatch');
    }

    return {
      status: 'verified',
      baseline: { id: manifest.baselineId, version: manifest.baselineVersion, sha256: manifest.baselineSha256 },
      historicalMigrations,
      forwardMigrations,
      systemCatalog: { version: SYSTEM_DEFINITION_CATALOG.version, sha256: SYSTEM_DEFINITION_CATALOG.sha256 },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'artifact-verification-failed';
    const safeReasons = new Set([
      'repository-root-invalid', 'repository-root-must-be-absolute', 'manifest-checksum-mismatch',
      'manifest-contract-invalid', 'baseline-checksum-mismatch', 'migration-directory-invalid',
      'migration-inventory-mismatch', 'migration-name-duplicate', 'migration-path-contract-invalid',
      'migration-file-inventory-mismatch', 'migration-checksum-mismatch', 'migration-provider-mismatch',
      'installation-artifact-inventory-mismatch', 'attestation-template-checksum-mismatch',
      'installation-artifact-directory-invalid',
      'artifact-path-invalid', 'artifact-file-invalid',
    ]);
    return { status: 'rejected', baseline: { id: '', version: 0, sha256: '' }, historicalMigrations: [], forwardMigrations: [], systemCatalog: { version: 0, sha256: '' }, reasonCode: safeReasons.has(reason) ? reason : 'artifact-verification-failed' };
  }
}
