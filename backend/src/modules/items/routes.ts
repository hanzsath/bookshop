import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';

const router = Router();
router.use(authenticate);

// ----------------------------------------------------------------
// Schemas
// ----------------------------------------------------------------
const MAX_PRICE = 9999999999.99;
const MAX_INVENTORY_INTEGER = 2147483647;

function hasAtMostTwoDecimalPlaces(value: number): boolean {
  const [coefficient, exponentText] = value.toString().toLowerCase().split('e');
  const fractionalDigits = coefficient.split('.')[1]?.length ?? 0;
  const exponent = exponentText ? Number(exponentText) : 0;

  return fractionalDigits - exponent <= 2;
}

function rejectEmptyNumericInput(value: unknown): unknown {
  return value === null || (typeof value === 'string' && value.trim() === '')
    ? Number.NaN
    : value;
}

const PriceSchema = z.preprocess(rejectEmptyNumericInput, z.coerce.number()
  .finite()
  .min(0)
  .max(MAX_PRICE)
  .refine(hasAtMostTwoDecimalPlaces, {
    message: 'Price must have no more than two decimal places',
  }));

const InventoryIntegerSchema = z.preprocess(
  rejectEmptyNumericInput,
  z.coerce.number().int().min(0).max(MAX_INVENTORY_INTEGER),
);

const ColorCodeSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, {
  message: 'Color must be a 6-digit hex code, such as #EEF2FF',
}).nullable();

const CreateSchema = z.object({
  sku: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().min(1).max(200),
  nameSi: z.string().trim().min(1).max(200),
  description: z.string().optional().nullable(),
  costPrice: PriceSchema,
  marketPrice: PriceSchema.optional().nullable(),
  sellingPrice: PriceSchema,
  colorCode: ColorCodeSchema.optional(),
  openingStock: InventoryIntegerSchema.default(0),
  lowStockThreshold: InventoryIntegerSchema.default(10),
  isActive: z.boolean().default(true),
  studentBillingEnabled: z.boolean().default(true),
});

const UpdateSchema = z.object({
  nameEn: z.string().trim().min(1).max(200).optional(),
  nameSi: z.string().trim().min(1).max(200).optional(),
  description: z.string().optional().nullable(),
  costPrice: PriceSchema.optional(),
  marketPrice: PriceSchema.optional().nullable(),
  sellingPrice: PriceSchema.optional(),
  colorCode: ColorCodeSchema.optional(),
  lowStockThreshold: InventoryIntegerSchema.optional(),
  isActive: z.boolean().optional(),
  studentBillingEnabled: z.boolean().optional(),
  // NOTE: SKU is not editable — sale_items references may depend on it.
  // NOTE: opening stock / quantity is not editable here — use the Stock page.
});

// Convert a number|string|null|undefined into a Prisma Decimal | null
// Used for the nullable `market_price` column.
function toNullableDecimal(v: unknown): Prisma.Decimal | null {
  if (v === null || v === undefined || v === '') return null;
  return new Prisma.Decimal(v as string | number);
}

// ----------------------------------------------------------------
// GET / — list items
// ----------------------------------------------------------------
const ItemListQuerySchema = z.object({
  q: OptionalSearchTextSchema,
  includeInactive: z.string().optional(),
}).passthrough();

router.get('/', authorize('items:edit'), validate(ItemListQuerySchema, 'query'), asyncHandler(async (req, res) => {
  const q = (req.query.q as string) || '';
  const includeInactive = req.query.includeInactive === 'true';

  const items = await prisma.item.findMany({
    where: {
      ...(includeInactive ? {} : { isActive: true }),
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
    take: 500,
  });

  res.json(items);
}));

// ----------------------------------------------------------------
// POST / — create item
// ----------------------------------------------------------------
router.post(
  '/',
  authorize('items:edit'),
  validate(CreateSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { openingStock, lowStockThreshold, marketPrice, colorCode, ...data } = req.body;

    try {
      const item = await prisma.$transaction(async (tx) => {
        const created = await tx.item.create({
          data: {
            ...data,
            sku: data.sku.trim(),
            nameEn: data.nameEn.trim(),
            nameSi: data.nameSi.trim(),
            marketPrice: toNullableDecimal(marketPrice),
            colorCode: colorCode ?? null,
          },
        });

        await tx.inventory.create({
          data: {
            itemId: created.id,
            quantity: openingStock,
            lowStockThreshold,
          },
        });

        if (openingStock > 0) {
          await tx.stockMovement.create({
            data: {
              itemId: created.id,
              quantityDelta: openingStock,
              reason: 'opening_stock',
              createdBy: req.user!.id,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: 'item.created',
            entityType: 'item',
            entityId: created.id,
            details: {
              sku: created.sku,
              nameEn: created.nameEn,
              costPrice: Number(created.costPrice),
              marketPrice: created.marketPrice == null ? null : Number(created.marketPrice),
              sellingPrice: Number(created.sellingPrice),
              openingStock,
              lowStockThreshold,
              isActive: created.isActive,
              studentBillingEnabled: created.studentBillingEnabled,
              colorCode: created.colorCode,
            },
          },
        });

        return created;
      });

      res.status(201).json(item);
    } catch (e: any) {
      if (e.code === 'P2002') {
        return res.status(409).json({ error: 'SKU already exists' });
      }
      throw e;
    }
  })
);

// ----------------------------------------------------------------
// PATCH /:id — edit item
// ----------------------------------------------------------------
router.patch(
  '/:id',
  authorize('items:edit'),
  validate(UpdateSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { id } = req.params;

    // Build the update payload explicitly so that "field not sent" means
    // "don't touch it" — but sending null for marketPrice clears it.
    const data: Prisma.ItemUpdateInput = {
      ...(req.body.nameEn !== undefined && { nameEn: req.body.nameEn.trim() }),
      ...(req.body.nameSi !== undefined && { nameSi: req.body.nameSi.trim() }),
      ...(req.body.description !== undefined && { description: req.body.description }),
      ...(req.body.costPrice !== undefined && { costPrice: req.body.costPrice }),
      ...(req.body.sellingPrice !== undefined && { sellingPrice: req.body.sellingPrice }),
      ...(req.body.colorCode !== undefined && { colorCode: req.body.colorCode }),
      ...(req.body.isActive !== undefined && { isActive: req.body.isActive }),
      ...(req.body.studentBillingEnabled !== undefined && {
        studentBillingEnabled: req.body.studentBillingEnabled,
      }),
      // NEW: allow explicit null to clear, or a number to set
      ...(req.body.marketPrice !== undefined && {
        marketPrice: toNullableDecimal(req.body.marketPrice),
      }),
    };

    try {
      const item = await prisma.$transaction(async (tx) => {
        const updated = await tx.item.update({
          where: { id },
          data,
        });

        if (req.body.lowStockThreshold !== undefined) {
          await tx.inventory.update({
            where: { itemId: id },
            data: { lowStockThreshold: req.body.lowStockThreshold },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: req.body.isActive === false
              ? 'item.deactivated'
              : req.body.isActive === true
                ? 'item.reactivated'
                : 'item.updated',
            entityType: 'item',
            entityId: id,
            details: req.body,
          },
        });

        return updated;
      });

      res.json(item);
    } catch (e: any) {
      if (e.code === 'P2025') return res.status(404).json({ error: 'Item not found' });
      throw e;
    }
  })
);

// ----------------------------------------------------------------
// DELETE /:id — soft delete (deactivate)
// Refuses hard delete; requires no active stock if deactivating?
// We allow deactivation even with stock — user can adjust stock first.
// ----------------------------------------------------------------
router.delete(
  '/:id',
  authorize('items:edit'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { id } = req.params;

    const existing = await prisma.item.findUnique({
      where: { id },
      include: { inventory: true },
    });
    if (!existing) return res.status(404).json({ error: 'Item not found' });

    if (!existing.isActive) {
      return res.json({ ok: true, alreadyInactive: true });
    }

    // Warn if there's still stock — but do not block, because a user may
    // want to retire an item regardless of remaining stock. The stock stays
    // in the inventory table for reporting purposes.
    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.item.update({
        where: { id },
        data: { isActive: false },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'item.deleted',
          entityType: 'item',
          entityId: id,
          details: {
            sku: item.sku,
            nameEn: item.nameEn,
            remainingStock: existing.inventory?.quantity ?? 0,
          },
        },
      });

      return item;
    });

    res.json({
      ok: true,
      item: updated,
      warning:
        (existing.inventory?.quantity ?? 0) > 0
          ? `Item had ${existing.inventory?.quantity} units in stock. It's now hidden from the catalogue but the stock remains in the system.`
          : null,
    });
  })
);

export default router;
