import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import net from 'node:net';

const privateDbAddress = process.env.BOOKSHOP_MAINTENANCE_PGTEST_DATABASE_IP;
const hostGateway = process.env.BOOKSHOP_MAINTENANCE_PGTEST_HOST_GATEWAY;
const canaryPort = Number(process.env.BOOKSHOP_MAINTENANCE_PGTEST_CANARY_PORT);
assert.match(privateDbAddress ?? '', /^10\.89\.44\.(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])$/);
assert.match(hostGateway ?? '', /^10\.89\.44\.(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])$/);
assert.ok(Number.isInteger(canaryPort) && canaryPort >= 1024 && canaryPort <= 65535);

const ipv4Routes = readFileSync('/proc/net/route', 'utf8').trim().split('\n').slice(1);
assert.equal(ipv4Routes.some((line) => line.trim().split(/\s+/)[1] === '00000000'), false, 'runner must not have an IPv4 default route');
const ipv6Routes = readFileSync('/proc/net/ipv6_route', 'utf8').trim().split('\n');
assert.equal(ipv6Routes.some((line) => /^0{32}\s+00\s/.test(line)), false, 'runner must not have an IPv6 default route');

const alias = await lookup('pgtest', { family: 4 });
assert.equal(alias.address, privateDbAddress, 'test DNS alias must resolve only to the private PostgreSQL container');
await assert.rejects(lookup('maintenance-pgtest-nonexistent.invalid', { family: 0 }));

for (const helperName of ['host.containers.internal', 'host.docker.internal']) {
  try {
    const host = await lookup(helperName, { family: 0 });
    assert.equal(host.address, hostGateway, `${helperName} resolves to an unverified host address`);
  } catch (error) {
    if (error?.code !== 'ENOTFOUND' && error?.code !== 'EAI_AGAIN') throw error;
  }
}

await new Promise((resolveProbe, rejectProbe) => {
  const socket = net.createConnection({ host: hostGateway, port: canaryPort });
  let complete = false;
  const finish = (error) => {
    if (complete) return;
    complete = true;
    socket.destroy();
    error ? rejectProbe(error) : resolveProbe();
  };
  socket.setTimeout(1500, () => finish());
  socket.once('connect', () => finish(new Error('runner reached the synthetic host-gateway canary')));
  socket.once('error', (error) => {
    if (['ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT'].includes(error.code ?? '')) finish();
    else finish(error);
  });
});

process.stdout.write('Runner routing, test-only DNS, and host-gateway canary checks passed.\n');
