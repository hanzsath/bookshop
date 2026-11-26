import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, checkGlobalPermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { authorizeRole } from '../../middleware/authorize-role.js';
import { getBusinessLogoForDocument } from '../settings/logo-routes.js';
import { ItemPdfExportSchema, buildItemPdfWhere } from './export-rules.js';
import { itemPdfDownloadMetadata, renderItemsPdf } from './pdf.js';
import { buildItemListWhere, ItemListQuerySchema } from './item-listing.js';
import { withMaintenanceProtectedTransaction } from '../maintenance/maintenance-transactions.js';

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

export const ItemUpdateSchema = z.object({
  sku: z.string().trim().min(1).max(60).optional(),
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
router.get('/', authorize('items:view'), validate(ItemListQuerySchema, 'query'), asyncHandler(async (req: AuthRequest, res) => {
  const query = req.query as z.infer<typeof ItemListQuerySchema>;
  const where = buildItemListWhere(query);
  const canEditItems = (await checkGlobalPermission(req.user!.id, req.user!.role, 'items:edit')).allowed;
  const itemSelect = {
    id: true, sku: true, nameEn: true, nameSi: true, description: true,
    sellingPrice: true, colorCode: true, isActive: true, studentBillingEnabled: true,
    createdAt: true, updatedAt: true,
    ...(canEditItems ? { costPrice: true, marketPrice: true } : {}),
    inventory: { select: { quantity: true, lowStockThreshold: true } },
  } satisfies Prisma.ItemSelect;
  if (query.limit !== undefined || query.offset !== undefined) {
    const limit = query.limit ?? 100;
    const offset = query.offset ?? 0;
    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        select: itemSelect,
        orderBy: [{ nameSi: 'asc' }, { id: 'asc' }],
        take: limit,
        skip: offset,
      }),
      prisma.item.count({ where }),
    ]);
    res.json({ items, total, limit, offset });
    return;
  }

  const items = await prisma.item.findMany({
    where,
    select: itemSelect,
    orderBy: [{ nameSi: 'asc' }, { id: 'asc' }],
    take: 500,
  });

  res.json(items);
}));

const MAX_PDF_ITEMS = 5000;
const MAX_SCANNED_ITEMS = 50000;
const PDF_BATCH_SIZE = 500;

router.post(
  '/export/pdf',
  authorizeRole('superadmin'),
  validate(ItemPdfExportSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const options = ItemPdfExportSchema.parse(req.body);
    const where = buildItemPdfWhere(options);
    const rows: Array<{
      id: string;
      sku: string;
      nameEn: string;
      nameSi: string;
      costPrice: { toString(): string };
      marketPrice: { toString(): string } | null;
      sellingPrice: { toString(): string };
      studentBillingEnabled: boolean;
      isActive: boolean;
      inventory: { quantity: number; lowStockThreshold: number } | null;
    }> = [];
    let cursor: string | undefined;
    let scanned = 0;

    while (true) {
      const batch = await prisma.item.findMany({
        where,
        select: {
          id: true,
          sku: true,
          nameEn: true,
          nameSi: true,
          costPrice: true,
          marketPrice: true,
          sellingPrice: true,
          studentBillingEnabled: true,
          isActive: true,
          inventory: { select: { quantity: true, lowStockThreshold: true } },
        },
        orderBy: { id: 'asc' },
        take: PDF_BATCH_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) break;
      scanned += batch.length;
      if (scanned > MAX_SCANNED_ITEMS) {
        throw Object.assign(new Error('Too many catalogue rows to filter safely. Narrow the search or filters.'), {
          status: 413,
        });
      }

      for (const item of batch) {
        const quantity = item.inventory?.quantity ?? 0;
        if (options.scope === 'matching' && options.stock === 'low') {
          const threshold = item.inventory?.lowStockThreshold ?? 10;
          if (quantity <= 0 || quantity > threshold) continue;
        }
        rows.push({ ...item, inventory: item.inventory });
        if (rows.length > MAX_PDF_ITEMS) {
          throw Object.assign(new Error(`This PDF supports up to ${MAX_PDF_ITEMS.toLocaleString()} matching items. Narrow the search or filters.`), {
            status: 413,
          });
        }
      }

      if (batch.length < PDF_BATCH_SIZE) break;
      cursor = batch[batch.length - 1].id;
    }

    const itemRows = rows.map((item) => ({
        sku: item.sku,
        nameEn: item.nameEn,
        nameSi: item.nameSi,
        costPrice: item.costPrice.toString(),
        marketPrice: item.marketPrice?.toString() ?? null,
        sellingPrice: item.sellingPrice.toString(),
        quantity: item.inventory?.quantity ?? 0,
        studentBillingEnabled: item.studentBillingEnabled,
        isActive: item.isActive,
      }));

    const [setting, logo] = await Promise.all([
      prisma.appSetting.findUnique({ where: { key: 'business_info' } }),
      options.includeCompanyHeader ? getBusinessLogoForDocument() : Promise.resolve(null),
    ]);
    const storedBusiness = setting?.value && typeof setting.value === 'object'
      ? setting.value as Record<string, unknown>
      : {};
    const business = {
      name: typeof storedBusiness.name === 'string' && storedBusiness.name.trim()
        ? storedBusiness.name : 'Kumari Enterprise',
      tagline: typeof storedBusiness.tagline === 'string' ? storedBusiness.tagline : 'School Supplies & Student Packages',
      address: typeof storedBusiness.address === 'string' ? storedBusiness.address : 'Eliwila, Makadura',
      phone: typeof storedBusiness.phone === 'string' ? storedBusiness.phone : '076 792 7167',
      email: typeof storedBusiness.email === 'string' ? storedBusiness.email : 'kumari@gmail.com',
    };
    const generatedAt = new Date();
    const pdf = await renderItemsPdf({ rows: itemRows, business, logo, options, generatedAt });
    const metadata = itemPdfDownloadMetadata(generatedAt);

    res.status(200);
    for (const [header, value] of Object.entries(metadata.headers)) res.setHeader(header, value);
    res.send(pdf);
  }),
);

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
      const item = await withMaintenanceProtectedTransaction(async (tx) => {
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
  validate(ItemUpdateSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { id } = req.params;

    // Build the update payload explicitly so that "field not sent" means
    // "don't touch it" — but sending null for marketPrice clears it.
    const data: Prisma.ItemUpdateInput = {
      ...(req.body.sku !== undefined && { sku: req.body.sku }),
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
      const item = await withMaintenanceProtectedTransaction(async (tx) => {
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
      if (e.code === 'P2002') return res.status(409).json({ error: 'SKU already exists' });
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
    const updated = await withMaintenanceProtectedTransaction(async (tx) => {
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
