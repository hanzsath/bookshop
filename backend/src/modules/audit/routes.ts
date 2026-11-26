import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import type { AuthRequest } from '../../middleware/authenticate.js';
import { authorize, checkGlobalPermission } from '../../middleware/authorize.js';
import { stripFinancialAuditDetails } from '../../lib/financial-response.js';
import { validate } from '../../middleware/validate.js';
import { AuditQuerySchema } from './audit-rules.js';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  authorize('audit:view'),
  validate(AuditQuerySchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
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

    const financeAllowed = (await checkGlobalPermission(req.user!.id, req.user!.role, 'finance:view')).allowed
      && (req.user!.role === 'superadmin' || req.user!.role === 'admin');
    res.json({
      items: financeAllowed ? items : items.map((entry) => ({
        ...entry,
        details: stripFinancialAuditDetails(entry.details),
      })),
      total, limit, offset,
    });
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
