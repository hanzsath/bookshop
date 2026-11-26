import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize, authorizeAnyCompany } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { MAX_PAGINATION_OFFSET } from '../../lib/pagination.js';
import { withMaintenanceProtectedTransaction } from '../maintenance/maintenance-transactions.js';

const router = Router();
router.use(authenticate);

// ----------------------------------------------------------------
// GET /api/alerts/low-stock
// Live list of items currently at/below their low-stock threshold.
// Enriched with the most recent unresolved alert timestamp (if any).
// ----------------------------------------------------------------
router.get('/low-stock', authorizeAnyCompany('students:view'), asyncHandler(async (_req, res) => {
  const items = await prisma.item.findMany({
    where: { isActive: true },
    select: {
      id: true, sku: true, nameEn: true, nameSi: true,
      inventory: { select: { quantity: true, lowStockThreshold: true } },
    },
    orderBy: [{ nameSi: 'asc' }],
  });

  const lowItems = items
    .map((it) => {
      const quantity = it.inventory?.quantity ?? 0;
      const threshold = it.inventory?.lowStockThreshold ?? 10;
      return {
        itemId: it.id,
        sku: it.sku,
        nameEn: it.nameEn,
        nameSi: it.nameSi,
        quantity,
        threshold,
        restoreQty: Math.max(0, threshold - quantity),
        isLow: quantity <= threshold,
        isOut: quantity <= 0,
      };
    })
    .filter((it) => it.isLow)
    .sort((a, b) => {
      // Out-of-stock first, then by shortfall (largest gap first)
      if (a.isOut !== b.isOut) return a.isOut ? -1 : 1;
      return b.restoreQty - a.restoreQty;
    });

  // Only alerts for currently low items can affect this response. Avoid
  // reading unrelated unresolved alerts, and skip the query when none qualify.
  if (lowItems.length === 0) {
    return res.json({ items: [], count: 0 });
  }

  const openAlerts = await prisma.stockAlert.findMany({
    where: {
      resolvedAt: null,
      itemId: { in: lowItems.map((item) => item.itemId) },
    },
    select: { id: true, itemId: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const alertByItem = new Map<string, { id: string; createdAt: Date }>();
  for (const a of openAlerts) {
    if (!alertByItem.has(a.itemId)) {
      alertByItem.set(a.itemId, { id: a.id, createdAt: a.createdAt });
    }
  }

  res.json({
    items: lowItems.map((it) => {
      const alert = alertByItem.get(it.itemId);
      return {
        ...it,
        alertId: alert?.id ?? null,
        alertedAt: alert ? alert.createdAt.toISOString() : null,
      };
    }),
    count: lowItems.length,
  });
}));

// ----------------------------------------------------------------
// GET /api/alerts/history — resolved alerts (paginated)
// ----------------------------------------------------------------
const HistorySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(MAX_PAGINATION_OFFSET).default(0),
});

router.get(
  '/history',
  authorizeAnyCompany('students:view'),
  validate(HistorySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { limit, offset } = req.query as any;

    const where = { resolvedAt: { not: null } };

    const [items, total] = await Promise.all([
      prisma.stockAlert.findMany({
        where,
        include: {
          item: { select: { id: true, sku: true, nameEn: true, nameSi: true } },
        },
        orderBy: { resolvedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.stockAlert.count({ where }),
    ]);

    res.json({ items, total, limit, offset });
  })
);

// ----------------------------------------------------------------
// POST /api/alerts/:id/read — mark one alert as read (badge dot)
// ----------------------------------------------------------------
router.post('/:id/read', authorize('stock:adjust'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updated = await withMaintenanceProtectedTransaction(async (tx) => {
    const alert = await tx.stockAlert.findUnique({ where: { id } });
    if (!alert) return null;
    return tx.stockAlert.update({
      where: { id },
      data: { isRead: true },
    });
  });
  if (!updated) return res.status(404).json({ error: 'Alert not found' });
  res.json(updated);
}));

// ----------------------------------------------------------------
// POST /api/alerts/read-all — mark all unresolved alerts as read
// ----------------------------------------------------------------
router.post('/read-all', authorize('stock:adjust'), asyncHandler(async (_req, res) => {
  const result = await withMaintenanceProtectedTransaction((tx) => tx.stockAlert.updateMany({
    where: { resolvedAt: null, isRead: false },
    data: { isRead: true },
  }));
  res.json({ updated: result.count });
}));

export default router;
