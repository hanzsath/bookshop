import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, authorizeAnyCompany } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

// ---- GET /api/stock  — inventory with item info ----
router.get('/', authorizeAnyCompany('students:view'), async (req, res) => {
  const q = (req.query.q as string) || '';
  const filter = (req.query.filter as string) || 'all'; // all | low | out | ok

  const items = await prisma.item.findMany({
    where: {
      isActive: true,
      ...(q
        ? {
            OR: [
              { sku: { contains: q, mode: 'insensitive' } },
              { nameEn: { contains: q, mode: 'insensitive' } },
              { nameSi: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: { inventory: true },
    orderBy: { nameSi: 'asc' },
  });

  const filtered = items.filter((it) => {
    const qty = it.inventory?.quantity ?? 0;
    const threshold = it.inventory?.lowStockThreshold ?? 10;
    if (filter === 'low') return qty > 0 && qty <= threshold;
    if (filter === 'out') return qty <= 0;
    if (filter === 'ok') return qty > threshold;
    return true;
  });

  res.json(filtered);
});

// ---- POST /api/stock/movements  — add / adjust stock ----
const MovementSchema = z.object({
  itemId: z.string().uuid(),
  quantityDelta: z.coerce.number().int().refine((v) => v !== 0, {
    message: 'Quantity cannot be zero',
  }),
  reason: z.enum(['opening_stock', 'purchase', 'return', 'adjustment']),
  note: z.string().max(500).optional().nullable(),
});

router.post(
  '/movements',
  authorize('stock:adjust'),
  validate(MovementSchema),
  async (req: AuthRequest, res) => {
    const { itemId, quantityDelta, reason, note } = req.body;
    const userId = req.user!.id;

    const item = await prisma.item.findUnique({ where: { id: itemId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    const result = await prisma.$transaction(async (tx) => {
      let inv;

      if (quantityDelta > 0) {
        inv = await tx.inventory.upsert({
          where: { itemId },
          create: {
            itemId,
            quantity: quantityDelta,
            lowStockThreshold: 10,
          },
          update: { quantity: { increment: quantityDelta } },
        });
      } else {
        const updated = await tx.inventory.updateMany({
          where: { itemId, quantity: { gte: -quantityDelta } },
          data: { quantity: { increment: quantityDelta } },
        });

        if (updated.count === 0) {
          const current = await tx.inventory.findUnique({ where: { itemId } });
          return {
            insufficient: true as const,
            currentQuantity: current?.quantity ?? 0,
          };
        }

        inv = await tx.inventory.findUniqueOrThrow({ where: { itemId } });
      }

      const movement = await tx.stockMovement.create({
        data: {
          itemId,
          quantityDelta,
          reason,
          note: note ?? null,
          createdBy: userId,
        },
      });

      // Resolve low-stock alert if stock now above threshold
      if (inv.quantity > inv.lowStockThreshold) {
        await tx.stockAlert.updateMany({
          where: { itemId, resolvedAt: null },
          data: { resolvedAt: new Date() },
        });
      }
      // Create alert if now below threshold and none open
      else if (inv.quantity <= inv.lowStockThreshold) {
        const existing = await tx.stockAlert.findFirst({
          where: { itemId, resolvedAt: null },
        });
        if (!existing) {
          await tx.stockAlert.create({
            data: {
              itemId,
              quantityAtAlert: inv.quantity,
              thresholdAtAlert: inv.lowStockThreshold,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: `stock.${reason}`,
          entityType: 'item',
          entityId: itemId,
          details: {
            quantityDelta,
            newQuantity: inv.quantity,
            reason,
            note: note ?? null,
          },
        },
      });

      return { movement, inventory: inv };
    });

    if ('insufficient' in result) {
      return res.status(400).json({
        error: `Cannot reduce stock below zero. Current: ${result.currentQuantity}, change: ${quantityDelta}`,
      });
    }

    res.status(201).json(result);
  }
);

// ---- PATCH /api/stock/threshold  — update low-stock threshold ----
const ThresholdSchema = z.object({
  lowStockThreshold: z.coerce.number().int().min(0).max(99999),
});

router.patch(
  '/:itemId/threshold',
  authorize('stock:adjust'),
  validate(ThresholdSchema),
  async (req: AuthRequest, res) => {
    const { itemId } = req.params;
    const { lowStockThreshold } = req.body;

    const item = await prisma.item.findUnique({ where: { id: itemId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    const inv = await prisma.inventory.upsert({
      where: { itemId },
      create: { itemId, quantity: 0, lowStockThreshold },
      update: { lowStockThreshold },
    });

    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'stock.threshold_updated',
        entityType: 'item',
        entityId: itemId,
        details: { lowStockThreshold },
      },
    });

    res.json(inv);
  }
);

// ---- GET /api/stock/movements?itemId=... — movement history ----
router.get('/movements', authorizeAnyCompany('students:view'), async (req, res) => {
  const itemId = req.query.itemId as string | undefined;
  const limit = Math.min(
    parseInt((req.query.limit as string) || '100', 10),
    500
  );

  const movements = await prisma.stockMovement.findMany({
    where: itemId ? { itemId } : undefined,
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      item: { select: { id: true, sku: true, nameEn: true, nameSi: true } },
      creator: { select: { id: true, displayName: true, username: true } },
    },
  });

  res.json(movements);
});

export default router;
