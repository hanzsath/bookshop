import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer, type Server } from 'node:http';
import { createPermissionManagementRouter, type PermissionManagementApi } from '../src/modules/permissions/global-routes.js';
import type { AuthRequest } from '../src/middleware/authenticate.js';

async function startApi(
  service: PermissionManagementApi,
  actorId = 'actor-superadmin',
  permissionManagementEnabled = true,
) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as AuthRequest).user = {
      id: req.header('x-actor-id') ?? actorId,
      username: 'test-actor',
      displayName: 'Test Actor',
      role: req.header('x-client-role') ?? 'viewer',
    };
    next();
  });
  app.use(createPermissionManagementRouter(service, permissionManagementEnabled));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected error' });
  });

  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind');
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

function makeApi(overrides: Partial<PermissionManagementApi> = {}) {
  const calls: unknown[][] = [];
  const api: PermissionManagementApi = {
    async listManageableUsers(actorId) {
      calls.push(['listManageableUsers', actorId]);
      return [
        {
          id: 'target-user',
          username: 'target',
          displayName: 'Target User',
          role: { name: 'user' },
        },
      ];
    },
    async listDefinitions(actorId) { calls.push(['listDefinitions', actorId]); return [{ key: 'reports:view' }]; },
    async getRoleDefaults(actorId, roleName) { calls.push(['getRoleDefaults', actorId, roleName]); return { role: roleName, permissions: [] }; },
    async setRoleDefault(actorId, roleName, key, effect) { calls.push(['setRoleDefault', actorId, roleName, key, effect]); return { changed: true, effect }; },
    async removeRoleDefault(actorId, roleName, key) { calls.push(['removeRoleDefault', actorId, roleName, key]); return { changed: true }; },
    async getUserAssignments(actorId, userId) { calls.push(['getUserAssignments', actorId, userId]); return []; },
    async setUserAssignment(actorId, userId, key, effect) { calls.push(['setUserAssignment', actorId, userId, key, effect]); return { changed: true, effect }; },
    async removeUserAssignment(actorId, userId, key) { calls.push(['removeUserAssignment', actorId, userId, key]); return { changed: true }; },
    async getEffectivePermissions(actorId, userId, companyId) { calls.push(['getEffectivePermissions', actorId, userId, companyId]); return { permissions: [] }; },
    ...overrides,
  };
  return { api, calls };
}

test('permission API lists manageable users using authenticated actor identity', async (t) => {
  const fixture = makeApi();
  const server = await startApi(fixture.api);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/manageable-users`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [
    {
      id: 'target-user',
      username: 'target',
      displayName: 'Target User',
      role: { name: 'user' },
    },
  ]);

  assert.deepEqual(fixture.calls[0], [
    'listManageableUsers',
    'actor-superadmin',
  ]);
});

test('permission API lists definitions and role defaults using authenticated actor identity', async (t) => {
  const fixture = makeApi();
  const server = await startApi(fixture.api);
  t.after(() => server.close());

  const definitions = await fetch(`${server.baseUrl}/definitions`);
  assert.equal(definitions.status, 200);
  assert.deepEqual(await definitions.json(), [{ key: 'reports:view' }]);

  const defaults = await fetch(`${server.baseUrl}/roles/admin/defaults`);
  assert.equal(defaults.status, 200);
  assert.deepEqual(await defaults.json(), { role: 'admin', permissions: [] });
  assert.deepEqual(fixture.calls.slice(0, 2), [
    ['listDefinitions', 'actor-superadmin'],
    ['getRoleDefaults', 'actor-superadmin', 'admin'],
  ]);
});

test('permission API validates role names, target IDs, effects, and strict request bodies', async (t) => {
  const fixture = makeApi();
  const server = await startApi(fixture.api);
  t.after(() => server.close());

  assert.equal((await fetch(`${server.baseUrl}/roles/custom/defaults`)).status, 400);
  assert.equal((await fetch(`${server.baseUrl}/users/not-a-uuid/assignments`)).status, 400);
  const invalidEffect = await fetch(`${server.baseUrl}/users/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/assignments/reports:view`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ effect: 'inherit', actorId: 'spoofed' }),
  });
  assert.equal(invalidEffect.status, 400);
  assert.equal(fixture.calls.length, 0);
});

test('permission API writes pass authenticated actor, target, key, and effect to the service', async (t) => {
  const fixture = makeApi();
  const server = await startApi(fixture.api);
  t.after(() => server.close());
  const targetId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const response = await fetch(`${server.baseUrl}/users/${targetId}/assignments/reports:view`, {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      'x-actor-id': 'actor-admin',
      'x-client-role': 'superadmin',
    },
    body: JSON.stringify({ effect: 'deny' }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, changed: true, effect: 'deny' });
  assert.deepEqual(fixture.calls[0], ['setUserAssignment', 'actor-admin', targetId, 'reports:view', 'deny']);

  const spoofedBody = await fetch(`${server.baseUrl}/users/${targetId}/assignments/reports:view`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ effect: 'allow', actorId: 'attacker' }),
  });
  assert.equal(spoofedBody.status, 400);
  assert.equal(fixture.calls.length, 1);
});

test('permission API effective endpoint validates company context and returns service result', async (t) => {
  const fixture = makeApi();
  const server = await startApi(fixture.api);
  t.after(() => server.close());
  const targetId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  assert.equal((await fetch(`${server.baseUrl}/users/${targetId}/effective?companyId=nope`)).status, 400);
  const response = await fetch(`${server.baseUrl}/users/${targetId}/effective?companyId=${targetId}`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { permissions: [] });
  assert.deepEqual(fixture.calls.at(-1), ['getEffectivePermissions', 'actor-superadmin', targetId, targetId]);
});

test('permission API returns 503 when permission management is disabled', async (t) => {
  const fixture = makeApi();

  const server = await startApi(
    fixture.api,
    'actor-superadmin',
    false,
  );

  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/definitions`);

  assert.equal(response.status, 503);

  assert.deepEqual(await response.json(), {
    error: 'Permission management APIs are currently unavailable',
    code: 'PERMISSION_MANAGEMENT_DISABLED',
  });

  assert.equal(fixture.calls.length, 0);

  const usersResponse = await fetch(`${server.baseUrl}/manageable-users`);

  assert.equal(usersResponse.status, 503);
  assert.deepEqual(await usersResponse.json(), {
    error: 'Permission management APIs are currently unavailable',
    code: 'PERMISSION_MANAGEMENT_DISABLED',
  });
});
