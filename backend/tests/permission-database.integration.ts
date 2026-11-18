import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer, type Server } from 'node:http';

import { prisma } from '../src/config/database.js';
import { PERMISSIONS } from '../src/middleware/authorize.js';
import { createAuthenticate } from '../src/middleware/authenticate.js';
import {
  createPermissionManagementRouter,
} from '../src/modules/permissions/global-routes.js';
import {
  permissionManagement,
} from '../src/lib/permission-management.js';

test('real session authentication and permission APIs work with PostgreSQL', async () => {
  const superadmin = await prisma.user.findFirst({
    where: {
      isActive: true,
      role: { name: 'superadmin' },
    },
    select: { id: true, username: true },
  });

  assert.ok(superadmin, 'An active Superadmin account is required');

  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = crypto
    .createHash('sha256')
    .update(rawToken)
    .digest('hex');

  let sessionId: string | undefined;
  let targetUserId: string | undefined;
  let server: Server | undefined;

  try {
    const session = await prisma.session.create({
      data: {
        userId: superadmin.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });

    sessionId = session.id;

    const authenticate = createAuthenticate((hash) =>
      prisma.session.findUnique({
        where: { tokenHash: hash },
        include: {
          user: {
            include: { role: true },
          },
        },
      }),
    );

    const app = express();
    app.use(express.json());
    app.use(cookieParser());

    app.use(
      '/api/permissions',
      authenticate,
      createPermissionManagementRouter(permissionManagement, true),
    );

    app.use((
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unexpected error',
      });
    });

    server = createServer(app);

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', resolve);
    });

    const address = server.address();
    assert.ok(address && typeof address !== 'string');

    const baseUrl = `http://127.0.0.1:${address.port}/api/permissions`;
    const headers = {
      Cookie: `session_token=${rawToken}`,
    };

    // 1. Real authentication and permission definition lookup.
    const definitionsResponse = await fetch(
      `${baseUrl}/definitions`,
      { headers },
    );

    assert.equal(definitionsResponse.status, 200);

    const definitions = await definitionsResponse.json() as Array<{
      key: string;
      scope: string;
    }>;

    assert.deepEqual(
      definitions.map(({ key }) => key).sort(),
      Object.keys(PERMISSIONS).sort(),
    );
    assert.deepEqual(
      definitions.filter(({ scope }) => scope === 'company').map(({ key }) => key).sort(),
      ['sales:create', 'sales:edit', 'sales:void', 'students:edit', 'students:view'],
    );
    assert(definitions.every(({ scope }) => scope === 'company' || scope === 'global'));

    // 2. Real role-default lookup.
    const defaultsResponse = await fetch(
      `${baseUrl}/roles/superadmin/defaults`,
      { headers },
    );

    assert.equal(defaultsResponse.status, 200);

    const defaults = await defaultsResponse.json() as {
      role: string;
      permissions: Array<{ key: string; effect: string | null }>;
    };

    assert.equal(defaults.role, 'superadmin');
    assert.equal(defaults.permissions.length, definitions.length);

    const protectedPermission = defaults.permissions.find(
      (item) => item.key === 'users:manage',
    );

    assert.ok(protectedPermission);
    assert.equal(protectedPermission.effect, null);

    // 3. Real effective-permission lookup for the Superadmin.
    const effectiveResponse = await fetch(
      `${baseUrl}/users/${superadmin.id}/effective`,
      { headers },
    );

    assert.equal(effectiveResponse.status, 200);

    const effective = await effectiveResponse.json() as {
      user: { id: string; role: string };
      permissions: Array<{ key: string; allowed: boolean }>;
    };

    assert.equal(effective.user.id, superadmin.id);
    assert.equal(effective.user.role, 'superadmin');
    assert.equal(effective.permissions.length, definitions.length);

    assert.equal(
      effective.permissions.find(
        (item) => item.key === 'users:manage',
      )?.allowed,
      true,
    );

    // 4. Create a temporary Viewer account for assignment testing.
    const viewerRole = await prisma.role.findUnique({
      where: { name: 'viewer' },
      select: { id: true },
    });

    assert.ok(viewerRole, 'Viewer role must exist');

    const target = await prisma.user.create({
      data: {
        roleId: viewerRole.id,
        username: `__permission_it_${crypto.randomUUID()}`,
        passwordHash: 'integration-test-only-not-a-real-password',
        displayName: 'Permission Integration Test',
      },
      select: { id: true },
    });

    targetUserId = target.id;

    // 5. Create a real global permission assignment through the API.
    const assignmentResponse = await fetch(
      `${baseUrl}/users/${target.id}/assignments/reports:view`,
      {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ effect: 'allow' }),
      },
    );

    assert.equal(assignmentResponse.status, 200);
    assert.deepEqual(await assignmentResponse.json(), {
      ok: true,
      changed: true,
      effect: 'allow',
    });

    // 6. Verify the assignment was persisted in PostgreSQL.
    const reportsPermission = await prisma.permissionDefinition.findUnique({
      where: { key: 'reports:view' },
      select: { id: true },
    });

    assert.ok(reportsPermission);

    const savedAssignment = await prisma.userPermissionAssignment.findUnique({
      where: {
        userId_permissionId: {
          userId: target.id,
          permissionId: reportsPermission.id,
        },
      },
    });

    assert.equal(savedAssignment?.effect, 'allow');

    // 7. Verify the audit event was persisted.
    const assignmentAudit = await prisma.auditLog.findFirst({
      where: {
        userId: superadmin.id,
        entityId: target.id,
        action: 'permissions.user_assignment.updated',
      },
    });

    assert.ok(assignmentAudit);
    assert.equal(
      assignmentAudit.details &&
        (assignmentAudit.details as Record<string, unknown>).permission,
      'reports:view',
    );

    // 8. Verify the permission is reflected in effective permissions.
    const targetEffectiveResponse = await fetch(
      `${baseUrl}/users/${target.id}/effective`,
      { headers },
    );

    assert.equal(targetEffectiveResponse.status, 200);

    const targetEffective = await targetEffectiveResponse.json() as {
      permissions: Array<{ key: string; allowed: boolean; reason: string }>;
    };

    const reportsEffective = targetEffective.permissions.find(
      (item) => item.key === 'reports:view',
    );

    assert.equal(reportsEffective?.allowed, true);
    assert.equal(reportsEffective?.reason, 'user-allow');

    // 9. Remove the assignment through the API.
    const removeResponse = await fetch(
      `${baseUrl}/users/${target.id}/assignments/reports:view`,
      {
        method: 'DELETE',
        headers,
      },
    );

    assert.equal(removeResponse.status, 200);
    assert.deepEqual(await removeResponse.json(), {
      ok: true,
      changed: true,
    });

    // 10. Verify assignment removal and both audit events.
    const removedAssignment = await prisma.userPermissionAssignment.findUnique({
      where: {
        userId_permissionId: {
          userId: target.id,
          permissionId: reportsPermission.id,
        },
      },
    });

    assert.equal(removedAssignment, null);

    const assignmentAuditCount = await prisma.auditLog.count({
      where: {
        userId: superadmin.id,
        entityId: target.id,
        action: {
          in: [
            'permissions.user_assignment.updated',
            'permissions.user_assignment.removed',
          ],
        },
      },
    });

    assert.equal(assignmentAuditCount, 2);

    console.log('Database integration checks passed.');
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server!.close((error) => error ? reject(error) : resolve());
      });
    }

    if (targetUserId) {
      await prisma.auditLog.deleteMany({
        where: {
          userId: superadmin.id,
          entityId: targetUserId,
          action: {
            in: [
              'permissions.user_assignment.updated',
              'permissions.user_assignment.removed',
            ],
          },
        },
      });

      await prisma.userPermissionAssignment.deleteMany({
        where: { userId: targetUserId },
      });

      await prisma.user.deleteMany({
        where: { id: targetUserId },
      });
    }

    if (sessionId) {
      await prisma.session.deleteMany({
        where: { id: sessionId },
      });
    }

    await prisma.$disconnect();
  }
});
