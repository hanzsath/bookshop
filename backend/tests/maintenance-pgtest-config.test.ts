import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGTEST_HOST_CONSTANTS, validateMaintenancePgTestResources } from './maintenance-pgtest-host-verify.mjs';
import {
  connectionUrlWithLimit,
  createClientAfterMaintenancePgTestGuard,
  PGTEST_DATABASE_NAME,
  PGTEST_IMAGE,
  PGTEST_NETWORK_NAME,
  PGTEST_RESOURCE_ID,
  PGTEST_ROLE_NAME,
  PGTEST_RUNNER_IMAGE,
  validateMaintenancePgTestConfig,
} from './helpers/maintenance-pgtest-config.js';

const target = {
  version: 1 as const,
  hostVerified: true as const,
  runId: 'f'.repeat(8) + '-' + 'f'.repeat(4) + '-4' + 'f'.repeat(3) + '-a' + 'f'.repeat(3) + '-' + 'f'.repeat(12),
  resourceId: PGTEST_RESOURCE_ID,
  databaseName: PGTEST_DATABASE_NAME,
  roleName: PGTEST_ROLE_NAME,
  networkName: PGTEST_NETWORK_NAME,
  networkId: 'a'.repeat(64),
  networkInternal: true as const,
  databaseContainerName: 'bookshop-maintenance-pgtest',
  databaseContainerId: 'b'.repeat(64),
  databaseImage: PGTEST_IMAGE,
  databaseImageId: `sha256:${'c'.repeat(64)}`,
  databaseAddress: '10.89.44.2',
  databasePort: 5432 as const,
  runnerContainerName: 'bookshop-maintenance-pgtest-runner',
  runnerContainerId: 'd'.repeat(64),
  runnerImage: PGTEST_RUNNER_IMAGE,
  runnerImageId: `sha256:${'e'.repeat(64)}`,
};

const validEnv = {
  BOOKSHOP_MAINTENANCE_PGTEST_AUTH: `ALLOW_WRITES:${PGTEST_RESOURCE_ID}`,
  BOOKSHOP_MAINTENANCE_PGTEST_RESOURCE: PGTEST_RESOURCE_ID,
  BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL:
    `postgresql://${PGTEST_ROLE_NAME}:synthetic-only-password@10.89.44.2:5432/${PGTEST_DATABASE_NAME}?sslmode=disable`,
} as NodeJS.ProcessEnv;

function hostResourceFixture() {
  const c = PGTEST_HOST_CONSTANTS;
  const runRoot = join(tmpdir(), 'maintenance-pgtest-fixture');
  const runId = target.runId;
  const label = { 'io.bookshop.maintenance-pgtest.run-id': runId };
  const containerBase = (name: string, image: string, imageId: string, user: string) => ({
    Name: `/${name}`,
    Id: imageId.slice(-64),
    Image: imageId,
    State: { Running: true },
    Path: '/bin/sh',
    Args: ['-c', 'sleep infinity'],
    Config: { Image: image, User: user, Labels: label, Env: ['PATH=/usr/local/bin', 'NODE_ENV=test'] },
    HostConfig: { NetworkMode: c.networkName, PidMode: 'private', IpcMode: 'private', SecurityOpt: ['no-new-privileges=true'], Privileged: false, CapAdd: [], CapDrop: ['ALL'], RestartPolicy: { Name: 'no' }, Memory: 805306368, MemorySwap: 805306368, NanoCpus: 1000000000, PortBindings: null },
    NetworkSettings: { Networks: { [c.networkName]: { IPAddress: '10.89.44.3', GlobalIPv6Address: '' } }, Ports: {} },
    Mounts: [],
  });
  const database = containerBase(c.databaseContainerName, c.databaseImage, c.databaseImageId, '70:70');
  database.Id = 'b'.repeat(64);
  database.NetworkSettings.Networks[c.networkName].IPAddress = '10.89.44.2';
  database.Config.Env = ['PATH=/usr/bin', 'PG_MAJOR=16', 'PG_VERSION=16.14', 'PGDATA=/var/lib/postgresql/data/pgdata', 'POSTGRES_USER=postgres', 'POSTGRES_DB=postgres', 'POSTGRES_PASSWORD=synthetic'];
  database.Mounts = [{ Type: 'tmpfs', Destination: '/var/lib/postgresql/data', RW: true }];
  const runner = containerBase(c.runnerContainerName, c.runnerImage, c.runnerImageId, '1000:1000');
  runner.Id = 'd'.repeat(64);
  runner.Config.Env = [
    'PATH=/usr/local/bin', 'NODE_VERSION=24.22.3', 'NODE_ENV=test',
    'BOOKSHOP_MAINTENANCE_PGTEST_AUTH=ALLOW_WRITES:bookshop-maintenance-pgtest',
    'BOOKSHOP_MAINTENANCE_PGTEST_RESOURCE=bookshop-maintenance-pgtest',
    'BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL=postgresql://synthetic',
    'BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_IP=10.89.44.2',
    'BOOKSHOP_MAINTENANCE_PGTEST_HOST_GATEWAY=10.89.44.1',
    'BOOKSHOP_MAINTENANCE_PGTEST_CANARY_PORT=45432',
  ];
  runner.Mounts = [
    { Destination: '/workspace', Source: join(runRoot, 'workspace'), RW: false },
    { Destination: '/run/maintenance-pgtest', Source: join(runRoot, 'config'), RW: false },
    { Destination: '/results', Source: join(runRoot, 'results'), RW: true },
  ];
  const network = { Name: c.networkName, ID: 'a'.repeat(64), Internal: true, IPv6Enabled: false, Subnets: [{ subnet: c.subnet, gateway: '10.89.44.1' }] };
  const databaseImage = { Id: c.databaseImageId };
  const runnerImage = { Id: c.runnerImageId };
  return { database, runner, network, databaseImage, runnerImage, runConfigDirectory: join(runRoot, 'config') };
}

test('runner requires explicit write authorization and the host-verified manifest', () => {
  assert.throws(() => validateMaintenancePgTestConfig({}, target), /explicit isolated PostgreSQL test-write authorization/i);
  assert.throws(() => validateMaintenancePgTestConfig({ ...validEnv, BOOKSHOP_MAINTENANCE_PGTEST_RESOURCE: 'other' }, target), /resource confirmation/i);
  assert.throws(() => validateMaintenancePgTestConfig(validEnv, undefined), /host-verified.*manifest/i);
  assert.throws(() => validateMaintenancePgTestConfig(validEnv, { ...target, hostVerified: false }), /hostVerified/i);
});

test('runner rejects wrong database, role, private endpoint, and production configuration fallback', () => {
  const invalidUrls = [
    `postgresql://${PGTEST_ROLE_NAME}:pw@10.89.44.2:5432/bookshop_prod`,
    `postgresql://other:pw@10.89.44.2:5432/${PGTEST_DATABASE_NAME}`,
    `postgresql://${PGTEST_ROLE_NAME}:pw@10.89.44.3:5432/${PGTEST_DATABASE_NAME}`,
    `postgresql://${PGTEST_ROLE_NAME}:pw@127.0.0.1:5432/${PGTEST_DATABASE_NAME}`,
    `postgresql://${PGTEST_ROLE_NAME}:pw@bookshop-db:5432/${PGTEST_DATABASE_NAME}`,
  ];
  for (const databaseUrl of invalidUrls) {
    assert.throws(() => validateMaintenancePgTestConfig({
      ...validEnv, BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL: databaseUrl,
    }, target));
  }
  assert.throws(() => validateMaintenancePgTestConfig({ ...validEnv, DATABASE_URL: 'redacted' }, target), /generic database connection/i);
  assert.throws(() => validateMaintenancePgTestConfig({ ...validEnv, DIRECT_URL: 'redacted' }, target), /generic database connection/i);
});

test('runner rejects malformed container, image, and network identities', () => {
  for (const invalid of [
    { ...target, databaseContainerId: 'not-a-container-id' },
    { ...target, runnerContainerId: 'not-a-container-id' },
    { ...target, databaseImageId: 'latest' },
    { ...target, runnerImageId: 'latest' },
    { ...target, networkId: 'network' },
    { ...target, runId: 'not-a-run' },
    { ...target, networkName: 'production-network' },
    { ...target, networkInternal: false },
    { ...target, databaseAddress: '192.0.2.4' },
    { ...target, databasePort: 5433 },
    { ...target, runnerImage: 'node:alpine' },
  ]) assert.throws(() => validateMaintenancePgTestConfig(validEnv, invalid));
});

test('client construction cannot happen until every runner-side guard passes', () => {
  let constructed = false;
  assert.throws(() => createClientAfterMaintenancePgTestGuard(
    { ...validEnv, BOOKSHOP_MAINTENANCE_PGTEST_AUTH: undefined },
    target,
    () => { constructed = true; return {}; },
  ));
  assert.equal(constructed, false);
  const config = createClientAfterMaintenancePgTestGuard(validEnv, target, (value) => {
    constructed = true;
    return value;
  });
  assert.equal(constructed, true);
  assert.equal(config.target.runnerContainerName, target.runnerContainerName);
});

test('host-side resource verifier rejects mismatched images, networks, exposed ports, and unsafe mounts', () => {
  const invalidCases = [
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.database.Image = 'sha256:' + '0'.repeat(64); },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.runner.NetworkSettings.Networks.production = { IPAddress: '172.20.0.3' }; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.network.Internal = false; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.network.ID = 'not-a-network'; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.database.HostConfig.PortBindings = { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5432' }] }; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.runner.HostConfig.NetworkMode = 'host'; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.runner.Config.Env.push('DATABASE_URL=redacted'); },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.runner.Mounts[0].RW = true; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.runner.Mounts[0].Source = '/var/www/bookshop-management'; },
    (fixture: ReturnType<typeof hostResourceFixture>) => { fixture.runner.HostConfig.Memory = 0; },
  ];
  for (const mutate of invalidCases) {
    const fixture = hostResourceFixture();
    mutate(fixture);
    assert.throws(() => validateMaintenancePgTestResources(fixture));
  }
});

test('host-side verifier emits identities only for a complete isolated two-container fixture', () => {
  const verified = validateMaintenancePgTestResources(hostResourceFixture());
  assert.equal(verified.hostVerified, true);
  assert.equal(verified.databaseAddress, '10.89.44.2');
  assert.equal(verified.databaseImageId, PGTEST_HOST_CONSTANTS.databaseImageId);
  assert.equal(verified.runnerImageId, PGTEST_HOST_CONSTANTS.runnerImageId);
  assert.match(verified.runId, /^[a-f0-9-]{36}$/i);
});

test('valid isolated target uses the private network endpoint and dedicated identities', () => {
  const config = validateMaintenancePgTestConfig(validEnv, target);
  assert.equal(config.target.resourceId, PGTEST_RESOURCE_ID);
  assert.equal(new URL(config.databaseUrl).hostname, target.databaseAddress);
  assert.equal(new URL(config.databaseUrl).pathname, `/${PGTEST_DATABASE_NAME}`);
  assert.equal(new URL(config.databaseUrl).username, PGTEST_ROLE_NAME);
});

test('connection pool limit helper changes only the explicit test URL', () => {
  const changed = connectionUrlWithLimit(validEnv.BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL!, 1);
  const parsed = new URL(changed);
  assert.equal(parsed.searchParams.get('connection_limit'), '1');
  assert.equal(parsed.password, 'synthetic-only-password');
  assert.equal(parsed.hostname, target.databaseAddress);
});
