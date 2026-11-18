import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import argon2 from 'argon2';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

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
    const user = await prisma.user.create({
      data: {
        username,
        passwordHash,
        displayName,
        email: email || null,
        roleId: role.id,
      },
      include: { role: true },
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'user.created',
        entityType: 'user',
        entityId: user.id,
        details: { username, roleName },
      },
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

  const target = await prisma.user.findUnique({
    where: { id },
    include: { role: true },
  });
  if (!target) return res.status(404).json({ error: 'User not found' });

  // Prevent removing the last active superadmin
  if (
    (body.roleName && body.roleName !== 'superadmin' && target.role.name === 'superadmin') ||
    (body.isActive === false && target.role.name === 'superadmin')
  ) {
    const remainingSuperadmins = await prisma.user.count({
      where: {
        role: { name: 'superadmin' },
        isActive: true,
        NOT: { id },
      },
    });
    if (remainingSuperadmins === 0) {
      return res.status(400).json({
        error: 'Cannot demote or deactivate the last active superadmin',
      });
    }
  }

  let roleId: number | undefined;
  if (body.roleName) {
    const role = await prisma.role.findUnique({ where: { name: body.roleName } });
    if (!role) return res.status(400).json({ error: 'Invalid role' });
    roleId = role.id;
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      displayName: body.displayName,
      email: body.email === '' ? null : body.email,
      roleId,
      isActive: body.isActive,
    },
    include: { role: true },
  });

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'user.updated',
      entityType: 'user',
      entityId: id,
      details: body,
    },
  });

  res.json(sanitize(updated));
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

  const target = await prisma.user.findUnique({
    where: { id },
    include: { role: true },
  });
  if (!target) return res.status(404).json({ error: 'User not found' });

  // Prevent removing the last active superadmin
  if (target.role.name === 'superadmin' && target.isActive) {
    const remaining = await prisma.user.count({
      where: {
        role: { name: 'superadmin' },
        isActive: true,
        NOT: { id },
      },
    });
    if (remaining === 0) {
      return res.status(400).json({
        error: 'Cannot delete the last active superadmin',
      });
    }
  }

  // Refuse hard delete if the user has linked financial records.
  // (Sales created by this user are immutable; user_id references must survive.)
  const salesCount = await prisma.sale.count({ where: { createdBy: id } });
  const salaryCount = await prisma.salaryEntry.count({ where: { enteredBy: id } });
  const expenseCount = await prisma.expense.count({ where: { enteredBy: id } });
  const paymentCount = await prisma.payment.count({ where: { receivedBy: id } });

  if (salesCount + salaryCount + expenseCount + paymentCount > 0) {
    return res.status(409).json({
      error:
        'Cannot delete — this user has historical records (sales, payments, salaries, or expenses). Deactivate the account instead.',
      details: { salesCount, salaryCount, expenseCount, paymentCount },
    });
  }

  await prisma.user.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'user.deleted',
      entityType: 'user',
      entityId: id,
      details: { username: target.username, roleName: target.role.name },
    },
  });

  res.json({ ok: true });
}));

// Strip password hash before returning user objects
function sanitize(user: any) {
  const { passwordHash, ...rest } = user;
  return rest;
}

export default router;
