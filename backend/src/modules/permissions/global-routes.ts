import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import { PermissionManagementError, permissionManagement } from '../../lib/permission-management.js';
import type { SystemRole } from '../../lib/permission-management.js';
import type { AuthRequest } from '../../middleware/authenticate.js';

export interface PermissionManagementApi {
  listDefinitions(actorId: string): Promise<unknown>;
  listManageableUsers(actorId: string): Promise<unknown>;
  getRoleDefaults(actorId: string, roleName: string): Promise<unknown>;
  setRoleDefault(actorId: string, roleName: string, permissionKey: string, effect: string): Promise<unknown>;
  removeRoleDefault(actorId: string, roleName: string, permissionKey: string): Promise<unknown>;
  getUserAssignments(actorId: string, targetId: string): Promise<unknown>;
  setUserAssignment(actorId: string, targetId: string, permissionKey: string, effect: string): Promise<unknown>;
  removeUserAssignment(actorId: string, targetId: string, permissionKey: string): Promise<unknown>;
  getEffectivePermissions(actorId: string, targetId: string, companyId?: string): Promise<unknown>;
}

const RoleSchema = z.enum(['superadmin', 'admin', 'user', 'viewer']);
const EffectSchema = z.enum(['allow', 'deny']);
const IdSchema = z.string().uuid();
const PermissionKeySchema = z.string().min(1).max(80);

function asyncHandler(
  handler: (req: AuthRequest, res: Response) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req as AuthRequest, res)).catch(next);
  };
}

function actorId(req: AuthRequest): string {
  if (!req.user?.id) throw new PermissionManagementError('Not authenticated', 401);
  return req.user.id;
}

function validateParam(schema: z.ZodTypeAny, value: string, res: Response): boolean {
  const parsed = schema.safeParse(value);
  if (parsed.success) return true;
  res.status(400).json({ error: 'Invalid path parameter', details: parsed.error.flatten() });
  return false;
}

export function createPermissionManagementRouter(
  service: PermissionManagementApi = permissionManagement,
  enabled = process.env.PERMISSION_MANAGEMENT_ENABLED === 'true',
) {
  const router = Router();

  // Protect only the new global permission API paths.
  // Do not block the existing company permission manager.
  router.use(
    ['/definitions', '/roles', '/users', '/manageable-users'],
    (_req: Request, res: Response, next: NextFunction) => {
      if (!enabled) {
        return res.status(503).json({
          error: 'Permission management APIs are currently unavailable',
          code: 'PERMISSION_MANAGEMENT_DISABLED',
        });
      }

      next();
    },
  );

  router.get('/manageable-users', async (req, res, next) => {
    try {
      const actorId = (req as AuthRequest).user!.id;
      const users = await service.listManageableUsers(actorId);
      res.json(users);
    } catch (error) {
      next(error);
    }
  });

  router.get('/definitions', asyncHandler(async (req, res) => {
    res.json(await service.listDefinitions(actorId(req)));
  }));

  router.get('/roles/:roleName/defaults', asyncHandler(async (req, res) => {
    if (!validateParam(RoleSchema, req.params.roleName, res)) return;
    res.json(await service.getRoleDefaults(actorId(req), req.params.roleName));
  }));

  router.put('/roles/:roleName/defaults/:permissionKey', asyncHandler(async (req, res) => {
    if (!validateParam(RoleSchema, req.params.roleName, res)) return;
    if (!validateParam(PermissionKeySchema, req.params.permissionKey, res)) return;
    const parsed = z.object({ effect: EffectSchema }).strict().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid role default', details: parsed.error.flatten() });
    }
    const result = await service.setRoleDefault(
      actorId(req),
      req.params.roleName as SystemRole,
      req.params.permissionKey,
      parsed.data.effect,
    );
    res.json({ ok: true, ...result as object });
  }));

  router.delete('/roles/:roleName/defaults/:permissionKey', asyncHandler(async (req, res) => {
    if (!validateParam(RoleSchema, req.params.roleName, res)) return;
    if (!validateParam(PermissionKeySchema, req.params.permissionKey, res)) return;
    const result = await service.removeRoleDefault(actorId(req), req.params.roleName, req.params.permissionKey);
    res.json({ ok: true, ...result as object });
  }));

  router.get('/users/:userId/assignments', asyncHandler(async (req, res) => {
    if (!validateParam(IdSchema, req.params.userId, res)) return;
    res.json(await service.getUserAssignments(actorId(req), req.params.userId));
  }));

  router.put('/users/:userId/assignments/:permissionKey', asyncHandler(async (req, res) => {
    if (!validateParam(IdSchema, req.params.userId, res)) return;
    if (!validateParam(PermissionKeySchema, req.params.permissionKey, res)) return;
    const parsed = z.object({ effect: EffectSchema }).strict().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user permission assignment', details: parsed.error.flatten() });
    }
    const result = await service.setUserAssignment(
      actorId(req),
      req.params.userId,
      req.params.permissionKey,
      parsed.data.effect,
    );
    res.json({ ok: true, ...result as object });
  }));

  router.delete('/users/:userId/assignments/:permissionKey', asyncHandler(async (req, res) => {
    if (!validateParam(IdSchema, req.params.userId, res)) return;
    if (!validateParam(PermissionKeySchema, req.params.permissionKey, res)) return;
    const result = await service.removeUserAssignment(actorId(req), req.params.userId, req.params.permissionKey);
    res.json({ ok: true, ...result as object });
  }));

  router.get('/users/:userId/effective', asyncHandler(async (req, res) => {
    if (!validateParam(IdSchema, req.params.userId, res)) return;
    const companyId = req.query.companyId;
    if (companyId !== undefined && (typeof companyId !== 'string' || !IdSchema.safeParse(companyId).success)) {
      return res.status(400).json({ error: 'Invalid companyId' });
    }
    res.json(await service.getEffectivePermissions(actorId(req), req.params.userId, companyId as string | undefined));
  }));

  router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof PermissionManagementError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  });

  return router;
}

export default createPermissionManagementRouter();
