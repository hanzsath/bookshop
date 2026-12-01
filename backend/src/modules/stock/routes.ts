import { syncStockAlert } from './sync-stock-alert.js';
import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, authorizeAnyCompany } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';
import { manualStockDecreaseMutation } from './manual-stock-rules.js';
import { calculateStockInResult } from './stock-in-rules.js';
import { createStockAdditionPdfHandler } from './stock-addition-report.js';

const router = Router();
router.use(authenticate);

router.get(
  '/additions/report.pdf',
  authorizeAnyCompany('students:view'),
  createStockAdditionPdfHandler(),
);

// ---- GET /api/stock  — inventory with item info ----
const StockListQuerySchema = z.object({
  q: OptionalSearchTextSchema,
  filter: z.string().optional(),
}).passthrough();

router.get('/', authorizeAnyCompany('students:view'), validate(StockListQuerySchema, 'query'), asyncHandler(async (req, res) => {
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
    select: {
      id: true, sku: true, nameEn: true, nameSi: true, isActive: true,
      createdAt: true, updatedAt: true,
      inventory: { select: { quantity: true, lowStockThreshold: true, updatedAt: true } },
    },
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
}));

// ---- POST /api/stock/movements  — add / adjust stock ----
const MovementFields = z.object({
  itemId: z.string().uuid(),
  reason: z.enum(['opening_stock', 'purchase', 'return', 'adjustment']),
  note: z.string().max(500).optional().nullable(),
});

const MovementSchema = z.union([
  MovementFields.extend({
    quantity: z.number().int().min(0).max(2_147_483_647),
    expectedQuantity: z.number().int().min(-2_147_483_648).max(2_147_483_647),
  }).strict(),
  MovementFields.extend({
    quantityDelta: z.number().int().min(-2_147_483_647).max(2_147_483_647).refine((v) => v !== 0, {
      message: 'Quantity cannot be zero',
    }),
  }).strict(),
]);

router.post(
  '/movements',
  authorize('stock:adjust'),
  validate(MovementSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as z.infer<typeof MovementSchema>;
    const { itemId, reason, note } = input;
    const userId = req.user!.id;

    const item = await prisma.item.findUnique({ where: { id: itemId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    const result = await prisma.$transaction(async (tx) => {
      let inv;
      let quantityDelta;

      if ('quantity' in input) {
        // The upsert obtains the inventory row lock, including when the row is new.
        const current = await tx.inventory.upsert({
          where: { itemId },
          create: { itemId, quantity: 0, lowStockThreshold: 10 },
          update: { quantity: { increment: 0 } },
        });
        if (current.quantity !== input.expectedQuantity) {
          throw Object.assign(new Error('Stock changed. Reopen the adjustment and confirm the new quantity.'), { status: 409 });
        }
        quantityDelta = input.quantity - current.quantity;
        if (quantityDelta === 0 || quantityDelta > 2_147_483_647) {
          throw Object.assign(new Error('Stock adjustment must be nonzero and within the supported range.'), { status: 400 });
        }
        inv = await tx.inventory.update({ where: { itemId }, data: { quantity: input.quantity } });
      } else if (input.quantityDelta > 0) {
        quantityDelta = input.quantityDelta;
        // Upsert with a no-op update obtains the row lock. The range check and
        // increment then happen against that locked value within this transaction.
        const current = await tx.inventory.upsert({
          where: { itemId },
          create: { itemId, quantity: 0, lowStockThreshold: 10 },
          update: { quantity: { increment: 0 } },
        });
        const resultingQuantity = calculateStockInResult(current.quantity, quantityDelta);
        if (resultingQuantity === null) {
          throw Object.assign(new Error('Stock increase exceeds the supported inventory range.'), { status: 400 });
        }
        inv = await tx.inventory.update({
          where: { itemId },
          data: { quantity: { increment: quantityDelta } },
        });
      } else {
        quantityDelta = input.quantityDelta;
        const updated = await tx.inventory.updateMany({
          ...manualStockDecreaseMutation(itemId, quantityDelta),
        });

        if (updated.count === 0) {
          const current = await tx.inventory.findUnique({ where: { itemId } });
          return {
            insufficient: true as const,
            currentQuantity: current?.quantity ?? 0,
            quantityDelta,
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

      await syncStockAlert(tx, inv);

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
        error: `Cannot reduce stock below zero. Current: ${result.currentQuantity}, change: ${result.quantityDelta}`,
      });
    }

    res.status(201).json(result);
  })
);

// ---- PATCH /api/stock/threshold  — update low-stock threshold ----
const ThresholdSchema = z.object({
  lowStockThreshold: z.coerce.number().int().min(0).max(99999),
});

router.patch(
  '/:itemId/threshold',
  authorize('stock:adjust'),
  validate(ThresholdSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { itemId } = req.params;
    const { lowStockThreshold } = req.body;

    const item = await prisma.item.findUnique({ where: { id: itemId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    const inv = await prisma.$transaction(async (tx) => {
      const updated = await tx.inventory.upsert({
        where: { itemId },
        create: { itemId, quantity: 0, lowStockThreshold },
        update: { lowStockThreshold },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'stock.threshold_updated',
          entityType: 'item',
          entityId: itemId,
          details: { lowStockThreshold },
        },
      });

      await syncStockAlert(tx, updated);
      return updated;
    });

    res.json(inv);
  })
);

// ---- GET /api/stock/movements?itemId=... — movement history ----
const MovementQuerySchema = z.object({
  itemId: z.string().uuid().optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().positive().safe()
    .transform((limit) => Math.min(limit, 500))
    .default(100),
});

router.get('/movements', authorizeAnyCompany('students:view'),
  validate(MovementQuerySchema, 'query'), asyncHandler(async (req, res) => {
  const { itemId, cursor, limit } = req.query as unknown as z.infer<typeof MovementQuerySchema>;

  const movements = await prisma.stockMovement.findMany({
    where: itemId ? { itemId } : undefined,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: limit,
    include: {
      item: { select: { id: true, sku: true, nameEn: true, nameSi: true } },
      creator: { select: { id: true, displayName: true, username: true } },
    },
  });

  // Keep the established array response; callers can request the next cursor
  // page when a full page is returned.
  res.json(movements);
}));

export default router;
