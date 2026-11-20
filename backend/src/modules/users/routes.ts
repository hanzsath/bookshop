import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import argon2 from 'argon2';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { revokeSessionsOnAccountStateChange } from '../../lib/auth-security.js';
import { assignUserToActiveCompanies } from '../../lib/company-assignments.js';

async function lockAccountChanges(tx: Prisma.TransactionClient, actorId: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(814637, 1)::text`;
  const actor = await tx.user.findFirst({
    where: { id: actorId, isActive: true, role: { name: 'superadmin' } },
    select: { id: true },
  });
  if (!actor) throw Object.assign(new Error('Forbidden'), { status: 403 });
}

const router = Router();
router.use(authenticate);
router.use(authorize('users:manage'));

// ---- GET /api/users — list all ----
router.get('/', asyncHandler(async (_req, res) => {
  const users = await prisma.user.findMany({
    orderBy: [{ isActive: 'desc' }, { displayName: 'asc' }],
    omit: { passwordHash: true },
    include: {
      role: { select: { id: true, name: true } },
      _count: { select: { sessions: true } },
    },
  });
  res.json(users);
}));

// ---- POST /api/users — create ----
const CreateSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, underscore, dash only'),
  password: z.string().min(8).max(200),
  displayName: z.string().min(1).max(150),
  email: z.string().email().max(254).optional().nullable().or(z.literal('')),
  roleName: z.enum(['superadmin', 'admin', 'user', 'viewer']),
});

router.post('/', validate(CreateSchema), asyncHandler(async (req: AuthRequest, res) => {
  const { username, password, displayName, email, roleName } = req.body;

  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role) return res.status(400).json({ error: 'Invalid role' });

  const passwordHash = await argon2.hash(password);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username,
          passwordHash,
          displayName,
          email: email || null,
          roleId: role.id,
        },
        include: { role: true },
      });

      await assignUserToActiveCompanies(tx, user.id);

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'user.created',
          entityType: 'user',
          entityId: user.id,
          details: { username, roleName },
        },
      });
      return user;
    });

    res.status(201).json(sanitize(user));
  } catch (e: any) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Username already exists' });
    throw e;
  }
}));

// ---- PATCH /api/users/:id — update display name / email / role ----
const UpdateSchema = z.object({
  displayName: z.string().min(1).max(150).optional(),
  email: z.string().email().max(254).optional().nullable().or(z.literal('')),
  roleName: z.enum(['superadmin', 'admin', 'user', 'viewer']).optional(),
  isActive: z.boolean().optional(),
});

router.patch('/:id', validate(UpdateSchema), asyncHandler(async (req: AuthRequest, res) => {
  const { id } = req.params;
  const body = req.body;

  const result = await prisma.$transaction(async (tx) => {
    await lockAccountChanges(tx, req.user!.id);
    const target = await tx.user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!target) throw Object.assign(new Error('User not found'), { status: 404 });

    // Prevent removing the last active superadmin
    if (target.isActive && (
      (body.roleName && body.roleName !== 'superadmin' && target.role.name === 'superadmin') ||
      (body.isActive === false && target.role.name === 'superadmin')
    )) {
      const remainingSuperadmins = await tx.user.count({
        where: {
          role: { name: 'superadmin' },
          isActive: true,
          NOT: { id },
        },
      });
      if (remainingSuperadmins === 0) {
        throw Object.assign(new Error('Cannot demote or deactivate the last active superadmin'), { status: 400 });
      }
    }

    let roleId: number | undefined;
    if (body.roleName) {
      const role = await tx.role.findUnique({ where: { name: body.roleName } });
      if (!role) throw Object.assign(new Error('Invalid role'), { status: 400 });
      roleId = role.id;
    }

    const updated = await tx.user.update({
      where: { id },
      data: {
        displayName: body.displayName,
        email: body.email === '' ? null : body.email,
        roleId,
        isActive: body.isActive,
      },
      include: { role: true },
    });

    if (body.isActive !== undefined) {
      await revokeSessionsOnAccountStateChange(tx, id, target.isActive, updated.isActive);
    }

    await tx.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'user.updated',
        entityType: 'user',
        entityId: id,
        details: body,
      },
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  res.json(sanitize(result));
}));

// ---- POST /api/users/:id/password — reset password ----
const PasswordSchema = z.object({
  password: z.string().min(8).max(200),
});

router.post('/:id/password', validate(PasswordSchema), asyncHandler(async (req: AuthRequest, res) => {
  const { id } = req.params;
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return res.status(404).json({ error: 'User not found' });

  const passwordHash = await argon2.hash(req.body.password);
  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { passwordHash } }),
    prisma.session.deleteMany({ where: { userId: id } }),
    prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'user.password_reset',
        entityType: 'user',
        entityId: id,
      },
    }),
  ]);

  res.json({ ok: true });
}));

// ---- DELETE /api/users/:id — hard delete, guarded ----
router.delete('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const { id } = req.params;

  if (id === req.user!.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }

  const result = await prisma.$transaction(async (tx) => {
    await lockAccountChanges(tx, req.user!.id);
    const target = await tx.user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!target) throw Object.assign(new Error('User not found'), { status: 404 });

    // Prevent removing the last active superadmin
    if (target.role.name === 'superadmin' && target.isActive) {
      const remaining = await tx.user.count({
        where: {
          role: { name: 'superadmin' },
          isActive: true,
          NOT: { id },
        },
      });
      if (remaining === 0) {
        throw Object.assign(new Error('Cannot delete the last active superadmin'), { status: 400 });
      }
    }

    // Refuse hard delete if the user has linked financial records.
    // (Sales created by this user are immutable; user_id references must survive.)
    const salesCount = await tx.sale.count({ where: { createdBy: id } });
    const salaryCount = await tx.salaryEntry.count({ where: { enteredBy: id } });
    const expenseCount = await tx.expense.count({ where: { enteredBy: id } });
    const paymentCount = await tx.payment.count({ where: { receivedBy: id } });

    if (salesCount + salaryCount + expenseCount + paymentCount > 0) {
      res.status(409).json({
        error:
          'Cannot delete — this user has historical records (sales, payments, salaries, or expenses). Deactivate the account instead.',
        details: { salesCount, salaryCount, expenseCount, paymentCount },
      });
        return null;
    }

    await tx.user.delete({ where: { id } });

    await tx.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'user.deleted',
        entityType: 'user',
        entityId: id,
        details: { username: target.username, roleName: target.role.name },
      },
    });
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  if (result !== true) {
    return res.status(409).json({
      error: 'Cannot delete — this user has historical records (sales, payments, salaries, or expenses). Deactivate the account instead.',
      details: result,
    });
  }
  res.json({ ok: true });
}));

// Strip password hash before returning user objects
function sanitize(user: any) {
  const { passwordHash, ...rest } = user;
  return rest;
}

export default router;
