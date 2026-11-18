import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

const QuerySchema = z.object({
  q: z.string().optional(),
  action: z.string().optional(),
  userId: z.string().uuid().optional(),
  entityType: z.string().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});

router.get(
  '/',
  authorize('audit:view'),
  validate(QuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { q, action, userId, entityType, from, to, limit, offset } = req.query as any;

    const where: any = {};

    if (userId) where.userId = userId;
    if (entityType) where.entityType = entityType;
    if (action) where.action = { startsWith: action }; // e.g. "item." matches all item actions
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(`${from}T00:00:00.000Z`);
      if (to) where.createdAt.lte = new Date(`${to}T23:59:59.999Z`);
    }
    if (q) {
      // Free-text search across action + details JSON
      where.OR = [
        { action: { contains: q, mode: 'insensitive' } },
        { entityType: { contains: q, mode: 'insensitive' } },
        { user: { displayName: { contains: q, mode: 'insensitive' } } },
        { user: { username: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              role: { select: { name: true } },
            },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json({ items, total, limit, offset });
  })
);

// Distinct actions currently in the log — populates the filter dropdown
router.get('/actions', authorize('audit:view'), asyncHandler(async (_req, res) => {
  const rows = await prisma.auditLog.groupBy({
    by: ['entityType'],
    _count: { _all: true },
    orderBy: { _count: { entityType: 'desc' } },
  });
  res.json(rows);
}));

// Distinct users who appear in the log
router.get('/users', authorize('audit:view'), asyncHandler(async (_req, res) => {
  const rows = await prisma.user.findMany({
    where: { auditLogs: { some: {} } },
    select: { id: true, username: true, displayName: true, role: { select: { name: true } } },
    orderBy: { displayName: 'asc' },
  });
  res.json(rows);
}));

export default router;
