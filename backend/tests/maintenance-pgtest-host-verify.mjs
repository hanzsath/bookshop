#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PGTEST_HOST_CONSTANTS = Object.freeze({
  databaseName: 'bookshop_maintenance_test',
  roleName: 'bookshop_maintenance_test',
  databaseContainerName: 'bookshop-maintenance-pgtest',
  runnerContainerName: 'bookshop-maintenance-pgtest-runner',
  databaseImage: 'docker.io/library/postgres:16-alpine',
  runnerImage: 'docker.io/library/node:24-bookworm-slim',
  databaseImageId: 'sha256:de3a4eab8fdfa507ea92aac488b916b08089e515db49b055fe71dfa271ba3a28',
  runnerImageId: 'sha256:5ba3c1ded6eada2ea16582327a87c672fb388f9ca362ee3ac0d78ed742b583c0',
  networkName: 'bookshop-maintenance-pgtest-net',
  subnet: '10.89.44.0/24',
  networkPrefix: '10.89.44.',
});
const maxMemory = 768 * 1024 * 1024;
const maxNanoCpus = 1_000_000_000;

function fail(message) { throw new Error(message); }

function checkIdentity(container, name, image, expectedImageId, localImage, running) {
  if (container.Name?.replace(/^\//, '') !== name ||
      ![image, expectedImageId].includes(container.Config?.Image) ||
      container.Image !== expectedImageId || localImage.Id !== expectedImageId) fail(`${name} name/image identity mismatch`);
  if (container.State?.Running !== running) fail(`${name} has an unexpected running state`);
  if (container.HostConfig?.NetworkMode === 'host') fail(`${name} uses host networking`);
  if (container.HostConfig?.PidMode === 'host' || container.HostConfig?.IpcMode === 'host') fail(`${name} shares a host namespace`);
  if (container.HostConfig?.Privileged === true) fail(`${name} is privileged`);
  if ((container.HostConfig?.CapAdd ?? []).length > 0) fail(`${name} has added Linux capabilities`);
  if (!(container.HostConfig?.CapDrop ?? []).includes('ALL')) fail(`${name} must drop all optional Linux capabilities`);
  if (!['', 'no', undefined].includes(container.HostConfig?.RestartPolicy?.Name)) fail(`${name} has an automatic restart policy`);
  if (Number(container.HostConfig?.Memory ?? 0) <= 0 || Number(container.HostConfig?.Memory) > maxMemory) fail(`${name} memory limit is absent or exceeds 768 MiB`);
  if (Number(container.HostConfig?.MemorySwap) !== Number(container.HostConfig?.Memory)) fail(`${name} swap limit must equal its memory limit`);
  if (Number(container.HostConfig?.NanoCpus ?? 0) <= 0 || Number(container.HostConfig?.NanoCpus) > maxNanoCpus) fail(`${name} CPU limit is absent or exceeds one CPU`);
  if (!(container.HostConfig?.SecurityOpt ?? []).some((value) => String(value).startsWith('no-new-privileges'))) fail(`${name} lacks no-new-privileges protection`);
  const labels = container.Config?.Labels ?? {};
  if (!labels['io.bookshop.maintenance-pgtest.run-id']) fail(`${name} lacks the approved run ownership label`);
}

function valuesFromEnv(entries) {
  return new Map((entries ?? []).map((entry) => {
    const text = String(entry);
    const at = text.indexOf('=');
    return [text.slice(0, at), text.slice(at + 1)];
  }));
}

export function validateMaintenancePgTestResources({ database, runner, network, databaseImage, runnerImage, runConfigDirectory }) {
  const c = PGTEST_HOST_CONSTANTS;
  checkIdentity(database, c.databaseContainerName, c.databaseImage, c.databaseImageId, databaseImage, true);
  checkIdentity(runner, c.runnerContainerName, c.runnerImage, c.runnerImageId, runnerImage, true);
  if (database.Config?.User !== '70:70' || runner.Config?.User !== '1000:1000') fail('Container runtime users do not match the unprivileged test policy');
  const databaseMounts = database.Mounts ?? [];
  if (databaseMounts.length !== 1 || databaseMounts[0].Type !== 'tmpfs' ||
      databaseMounts[0].Destination !== '/var/lib/postgresql/data' || databaseMounts[0].RW !== true) {
    fail('Database may use only its bounded ephemeral data tmpfs and must not mount host storage');
  }

  const runId = database.Config?.Labels?.['io.bookshop.maintenance-pgtest.run-id'];
  if (!/^[a-f0-9-]{36}$/i.test(runId ?? '')) fail('Run ownership label must be a UUID for this invocation');
  if (runner.Config?.Labels?.['io.bookshop.maintenance-pgtest.run-id'] !== runId) fail('Container run ownership labels differ');
  if ((network.Name ?? network.name) !== c.networkName || (network.Internal ?? network.internal) !== true) fail('Test network is not the expected internal network');
  const rawSubnets = network.Subnets ?? network.subnets ?? [];
  const subnets = rawSubnets.map((entry) => ({
    subnet: entry.subnet ?? entry.Subnet,
    gateway: entry.gateway ?? entry.Gateway,
  }));
  if (!subnets.some((entry) => entry.subnet === c.subnet)) fail('Test network subnet is not the approved isolated CIDR');
  if ((network.IPv6Enabled ?? network.ipv6_enabled) === true) fail('Test network must not enable IPv6');
  const networkId = network.ID ?? network.Id ?? network.id;
  if (!/^[a-f0-9]{64}$/i.test(networkId ?? '')) fail('Test network ID is missing or malformed');

  const dbNetworks = Object.keys(database.NetworkSettings?.Networks ?? {});
  const runnerNetworks = Object.keys(runner.NetworkSettings?.Networks ?? {});
  if (dbNetworks.length !== 1 || dbNetworks[0] !== c.networkName ||
      runnerNetworks.length !== 1 || runnerNetworks[0] !== c.networkName) fail('Each test container must attach only to the dedicated network');
  const dbNetwork = database.NetworkSettings.Networks[c.networkName];
  const runnerNetwork = runner.NetworkSettings.Networks[c.networkName];
  if (!dbNetwork?.IPAddress?.startsWith(c.networkPrefix) || !runnerNetwork?.IPAddress?.startsWith(c.networkPrefix) ||
      dbNetwork.GlobalIPv6Address || runnerNetwork.GlobalIPv6Address) fail('Private IPv4 network addresses are unavailable or IPv6 is enabled');
  if (Object.keys(database.HostConfig?.PortBindings ?? {}).length || Object.keys(runner.HostConfig?.PortBindings ?? {}).length) fail('Test containers must not publish host ports');
  if (Object.keys(database.NetworkSettings?.Ports ?? {}).some((port) => (database.NetworkSettings.Ports[port] ?? []).length)) fail('Database has a published port');

  const runnerCommand = [runner.Path, ...(runner.Args ?? [])].join(' ');
  if (!/\/bin\/sh.*-c.*sleep infinity/.test(runnerCommand)) fail('Runner must be idle during host target verification');
  const runnerEnv = valuesFromEnv(runner.Config?.Env);
  const allowedRunnerEnvNames = new Set([
    'PATH', 'HOME', 'NODE_VERSION', 'YARN_VERSION', 'COREPACK_HOME', 'NODE_ENV',
    'BOOKSHOP_MAINTENANCE_PGTEST_AUTH', 'BOOKSHOP_MAINTENANCE_PGTEST_RESOURCE',
    'BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_URL', 'BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_IP',
    'BOOKSHOP_MAINTENANCE_PGTEST_HOST_GATEWAY', 'BOOKSHOP_MAINTENANCE_PGTEST_CANARY_PORT',
  ]);
  if ([...runnerEnv.keys()].some((name) => !allowedRunnerEnvNames.has(name)) ||
      runnerEnv.has('DATABASE_URL') || runnerEnv.has('DIRECT_URL')) fail('Runner environment is not the explicit allowlist');
  const networkGateway = subnets.find((entry) => entry.subnet === c.subnet)?.gateway;
  if (runnerEnv.get('BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_IP') !== dbNetwork.IPAddress ||
      runnerEnv.get('BOOKSHOP_MAINTENANCE_PGTEST_HOST_GATEWAY') !== networkGateway ||
      runnerEnv.get('BOOKSHOP_MAINTENANCE_PGTEST_CANARY_PORT') !== '45432') fail('Runner network probes do not match the inspected test network');

  const databaseEnv = valuesFromEnv(database.Config?.Env);
  const allowedDatabaseEnvNames = new Set(['PATH', 'GOSU_VERSION', 'LANG', 'PG_MAJOR', 'PG_VERSION', 'PG_SHA256', 'DOCKER_PG_LLVM_DEPS', 'PGDATA', 'POSTGRES_USER', 'POSTGRES_DB', 'POSTGRES_PASSWORD']);
  if ([...databaseEnv.keys()].some((name) => !allowedDatabaseEnvNames.has(name)) ||
      databaseEnv.get('POSTGRES_DB') !== 'postgres' || databaseEnv.get('POSTGRES_USER') !== 'postgres' ||
      databaseEnv.get('PGDATA') !== '/var/lib/postgresql/data/pgdata') fail('Database environment is not the explicit test allowlist');

  const runConfig = resolve(runConfigDirectory);
  const runRoot = resolve(runConfig, '..');
  const mounts = runner.Mounts ?? [];
  if (mounts.length !== 3) fail('Runner must have exactly the workspace, target-config, and results mounts');
  const byDestination = new Map(mounts.map((mount) => [mount.Destination, mount]));
  if (byDestination.get('/workspace')?.RW !== false || byDestination.get('/run/maintenance-pgtest')?.RW !== false ||
      byDestination.get('/results')?.RW !== true) fail('Runner mount access does not match read-only source/results-only write policy');
  for (const [destination, expectedSource] of [
    ['/workspace', resolve(runRoot, 'workspace')],
    ['/run/maintenance-pgtest', runConfig],
    ['/results', resolve(runRoot, 'results')],
  ]) {
    const source = byDestination.get(destination)?.Source;
    if (!source || resolve(source) !== expectedSource) fail(`Runner mount ${destination} is outside the allowlisted run directory`);
    const rel = relative(runRoot, resolve(source));
    if (rel === '..' || rel.startsWith(`..${sep}`) || resolve(source) === runRoot) fail(`Runner mount ${destination} escapes the run directory`);
  }
  if (mounts.some((mount) => /podman\.sock|docker\.sock|\.env|\.ssh|backup/i.test(mount.Source ?? ''))) fail('Runner mount includes a forbidden host resource');

  return {
    version: 1,
    hostVerified: true,
    runId,
    resourceId: c.databaseContainerName,
    databaseName: c.databaseName,
    roleName: c.roleName,
    networkName: c.networkName,
    networkId,
    networkInternal: true,
    databaseContainerName: c.databaseContainerName,
    databaseContainerId: database.Id,
    databaseImage: c.databaseImage,
    databaseImageId: database.Image,
    databaseAddress: dbNetwork.IPAddress,
    databasePort: 5432,
    runnerContainerName: c.runnerContainerName,
    runnerContainerId: runner.Id,
    runnerImage: c.runnerImage,
    runnerImageId: runner.Image,
  };
}

function inspect(args) {
  return JSON.parse(execFileSync('podman', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
}
function onlyOne(rows, label) {
  if (!Array.isArray(rows) || rows.length !== 1) fail(`Expected exactly one ${label}`);
  return rows[0];
}

function main() {
  const runConfigDirectory = process.argv[2];
  if (!runConfigDirectory) fail('Usage: maintenance-pgtest-host-verify.mjs RUN_CONFIG_DIRECTORY');
  const runConfig = resolve(runConfigDirectory);
  const targetFile = resolve(runConfig, 'target.json');
  if (dirname(targetFile) !== runConfig) fail('Target manifest must remain inside the run configuration directory');
  const [database] = inspect(['inspect', '--format', 'json', PGTEST_HOST_CONSTANTS.databaseContainerName]);
  const [runner] = inspect(['inspect', '--format', 'json', PGTEST_HOST_CONSTANTS.runnerContainerName]);
  const [network] = inspect(['network', 'inspect', '--format', 'json', PGTEST_HOST_CONSTANTS.networkName]);
  const [databaseImage] = inspect(['image', 'inspect', '--format', 'json', PGTEST_HOST_CONSTANTS.databaseImage]);
  const [runnerImage] = inspect(['image', 'inspect', '--format', 'json', PGTEST_HOST_CONSTANTS.runnerImage]);
  const target = validateMaintenancePgTestResources({ database, runner, network, databaseImage, runnerImage, runConfigDirectory: runConfig });
  writeFileSync(targetFile, `${JSON.stringify(target, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  chmodSync(targetFile, 0o600);
  process.stdout.write(`Verified isolated runner and database identities; target manifest: ${targetFile}\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); }
  catch (error) {
    process.stderr.write(`Test resource verification failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    process.exitCode = 1;
  }
}
