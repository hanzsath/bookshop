import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';

export const PGTEST_RESOURCE_ID = 'bookshop-maintenance-pgtest';
export const PGTEST_DATABASE_NAME = 'bookshop_maintenance_test';
export const PGTEST_ROLE_NAME = 'bookshop_maintenance_test';
export const PGTEST_CONTAINER_NAME = 'bookshop-maintenance-pgtest';
export const PGTEST_RUNNER_NAME = 'bookshop-maintenance-pgtest-runner';
export const PGTEST_NETWORK_NAME = 'bookshop-maintenance-pgtest-net';
export const PGTEST_IMAGE = 'docker.io/library/postgres:16-alpine';
export const PGTEST_RUNNER_IMAGE = 'docker.io/library/node:24-bookworm-slim';
export const PGTEST_TARGET_FILE = '/run/maintenance-pgtest/target.json';

export interface MaintenancePgTestTarget {
  version: 1;
  hostVerified: true;
  runId: string;
  resourceId: string;
  databaseName: string;
  roleName: string;
  networkName: string;
  networkId: string;
  networkInternal: true;
  databaseContainerName: string;
  databaseContainerId: string;
  databaseImage: string;
  databaseImageId: string;
  databaseAddress: string;
  databasePort: 5432;
  runnerContainerName: string;
  runnerContainerId: string;
  runnerImage: string;
  runnerImageId: string;
}

export interface MaintenancePgTestConfig {
  target: MaintenancePgTestTarget;
  databaseUrl: string;
}

function requireString(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required`);
}

const expectedValues: Record<string, unknown> = {
  version: 1,
  hostVerified: true,
  resourceId: PGTEST_RESOURCE_ID,
  databaseName: PGTEST_DATABASE_NAME,
  roleName: PGTEST_ROLE_NAME,
  networkName: PGTEST_NETWORK_NAME,
  networkInternal: true,
  databaseContainerName: PGTEST_CONTAINER_NAME,
  databaseImage: PGTEST_IMAGE,
  databasePort: 5432,
  runnerContainerName: PGTEST_RUNNER_NAME,
  runnerImage: PGTEST_RUNNER_IMAGE,
};

function isPrivateIPv4(address: string): boolean {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  return octets[0] === 10 || octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31 ||
    octets[0] === 192 && octets[1] === 168;
}

export function validateMaintenancePgTestConfig(
  env: NodeJS.ProcessEnv,
  rawTarget: unknown,
): MaintenancePgTestConfig {
  if (env.BOOKSHOP_MAINTENANCE_PGTEST_AUTH !== `ALLOW_WRITES:${PGTEST_RESOURCE_ID}`) {
    throw new Error('Explicit isolated PostgreSQL test-write authorization is required');
  }
  if (env.BOOKSHOP_MAINTENANCE_PGTEST_RESOURCE !== PGTEST_RESOURCE_ID) {
    throw new Error('The isolated PostgreSQL resource confirmation does not match');
  }
  if (env.DATABASE_URL || env.DIRECT_URL) {
    throw new Error('Generic database connection variables are forbidden in the test runner');
  }
  requireString(env.BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL, 'Explicit test database URL');
  if (!rawTarget || typeof rawTarget !== 'object' || Array.isArray(rawTarget)) {
    throw new Error('Host-verified PostgreSQL runner target manifest is required');
  }
  const target = rawTarget as Record<string, unknown>;
  const allowedKeys = new Set([
    'version', 'hostVerified', 'runId', 'resourceId', 'databaseName', 'roleName', 'networkName', 'networkId',
    'networkInternal', 'databaseContainerName', 'databaseContainerId', 'databaseImage', 'databaseImageId',
    'databaseAddress', 'databasePort', 'runnerContainerName', 'runnerContainerId', 'runnerImage', 'runnerImageId',
  ]);
  if (Object.keys(target).some((key) => !allowedKeys.has(key))) throw new Error('Test target manifest contains unsupported fields');
  for (const [key, expected] of Object.entries(expectedValues)) {
    if (target[key] !== expected) throw new Error(`Test target ${key} must match the verified isolated resource`);
  }
  const idFields = ['networkId', 'databaseContainerId', 'databaseImageId', 'runnerContainerId', 'runnerImageId'] as const;
  for (const field of idFields) requireString(target[field], `Test target ${field}`);
  requireString(target.runId, 'Test target runId');
  if (!/^[a-f0-9-]{36}$/i.test(target.runId as string)) throw new Error('Test target runId is invalid');
  for (const field of ['networkId', 'databaseContainerId', 'runnerContainerId'] as const) {
    if (!/^[a-f0-9]{12,64}$/i.test(target[field] as string)) throw new Error(`Test target ${field} is invalid`);
  }
  for (const field of ['databaseImageId', 'runnerImageId'] as const) {
    if (!/^sha256:[a-f0-9]{64}$/i.test(target[field] as string)) throw new Error(`Test target ${field} is invalid`);
  }
  requireString(target.databaseAddress, 'Private test database address');
  if (isIP(String(target.databaseAddress)) !== 4 || !isPrivateIPv4(String(target.databaseAddress)) ||
      !String(target.databaseAddress).startsWith('10.89.44.')) {
    throw new Error('Database endpoint must be a private IPv4 address on the isolated test network');
  }

  const databaseUrl = env.BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL!;
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('Test database URL is malformed');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error('Test URL must use PostgreSQL');
  if (decodeURIComponent(parsed.pathname.replace(/^\//, '')) !== PGTEST_DATABASE_NAME) {
    throw new Error('Database URL does not target the dedicated maintenance test database');
  }
  if (decodeURIComponent(parsed.username) !== PGTEST_ROLE_NAME) {
    throw new Error('Database URL must use the dedicated maintenance test role');
  }
  if (parsed.hostname !== target.databaseAddress || Number(parsed.port || 5432) !== 5432) {
    throw new Error('Database URL must target the exact private PostgreSQL container endpoint');
  }
  if (!parsed.password) throw new Error('Dedicated test-role credentials must be supplied explicitly');
  return { target: target as unknown as MaintenancePgTestTarget, databaseUrl };
}

export function readMaintenancePgTestConfig(
  env: NodeJS.ProcessEnv = process.env,
  targetFile = PGTEST_TARGET_FILE,
): MaintenancePgTestConfig {
  let target: unknown;
  try {
    target = JSON.parse(readFileSync(targetFile, 'utf8'));
  } catch {
    throw new Error('Host-verified PostgreSQL target manifest is missing or unreadable');
  }
  return validateMaintenancePgTestConfig(env, target);
}

export function createClientAfterMaintenancePgTestGuard<T>(
  env: NodeJS.ProcessEnv,
  rawTarget: unknown,
  createClient: (config: MaintenancePgTestConfig) => T,
): T {
  const config = validateMaintenancePgTestConfig(env, rawTarget);
  return createClient(config);
}

export function connectionUrlWithLimit(databaseUrl: string, limit: number): string {
  const parsed = new URL(databaseUrl);
  parsed.searchParams.set('connection_limit', String(limit));
  return parsed.toString();
}
