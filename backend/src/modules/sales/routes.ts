import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorizeCompany } from '../../middleware/authorize-company.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { validate } from '../../middleware/validate.js';
import { PaginationQuerySchema } from '../../lib/pagination.js';
import {
  assertSaleEditAllowed,
  assertStudentIdentityAvailable,
  getSaleEditInventoryAdjustments,
  getSaleEditRevision,
  resolveSaleEditItemSnapshot,
  UpdateSaleItemSchema,
  UpdateSaleSchema,
} from './sale-edit-rules.js';
import { persistSaleEdit } from './sale-edit-persistence.js';
import { lockSaleForUpdate, voidSaleInTransaction } from './sale-transactions.js';
import {
  calculateSaleTotals,
  getStockShortages,
  getStudentBillingDisabledItems,
  packingChargeSchema,
} from './sale-rules.js';

const router = Router();
router.use(authenticate);

// ---- shared helpers ----

async function nextSaleNumber(
  companyCode: string,
  tx: Prisma.TransactionClient,
): Promise<string> {
  const prefix = `INV-${companyCode}-`;
  const last = await tx.sale.findFirst({
    where: { saleNumber: { startsWith: prefix } },
    orderBy: { saleNumber: 'desc' },
    select: { saleNumber: true },
  });

  let nextSeq = 1;

  if (last) {
    const tail = last.saleNumber.slice(prefix.length);
    const n = parseInt(tail, 10);

    if (!isNaN(n)) {
      nextSeq = n + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(5, '0')}`;
}

// Coerce number|null|undefined → Prisma.Decimal|null
function toNullableDecimal(v: unknown): Prisma.Decimal | null {
  if (v === null || v === undefined || v === '') return null;
  return new Prisma.Decimal(v as string | number);
}

// ---- schemas ----

const SaleLineSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.coerce.number().int().positive(),
  // Optional MRP override; when omitted, snapshot item.marketPrice.
  marketPrice: z.coerce.number().min(0).optional().nullable(),
});

const BaseSaleSchema = z.object({
  companyId: z.string().uuid(),
  items: z.array(SaleLineSchema).min(1),
  notes: z.string().optional().nullable(),
  overrideStock: z.boolean().optional().default(false),
  overrideReason: z.string().optional(),

  // Reusable validation: 0 allowed, maximum 2 decimal places, ≤ Rs. 100,000.
  packingCharge: packingChargeSchema,
});

const CreateSaleSchema = BaseSaleSchema.extend({
  studentId: z.string().uuid(),
});

const CreateSaleWithStudentSchema = BaseSaleSchema.extend({
  student: z.discriminatedUnion('mode', [
    z.object({
      mode: z.literal('existing'),
      studentId: z.string().uuid(),
    }),
    z.object({
      mode: z.literal('new'),
      studentNumber: z.string().trim().min(1).max(50),
      barcode: z.string().trim().min(1).max(100),
      fullName: z.string().trim().max(200).optional().default(''),
      phone: z.string().max(30).optional().nullable(),
      email: z.string().email().max(254).optional().nullable().or(z.literal('')),
      address: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    }),
  ]),
});

const SaleIdSchema = z.object({ id: z.string().uuid() });

const SalesSearchSchema = z.object({
  companyId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  status: z.enum(['all', 'completed', 'void']).default('all'),
}).merge(PaginationQuerySchema);

// ---- internal: run sale in transaction ----

interface RunSaleArgs {
  companyId: string;
  studentId: string;
  items: {
    itemId: string;
    quantity: number;
    marketPrice?: number | null;
  }[];
  notes?: string | null;
  packingCharge?: number;
  overrideStock: boolean;
  overrideReason?: string;
  userRole: string;
  userId: string;
}

async function runSale(args: RunSaleArgs) {
  const {
    companyId,
    studentId,
    items,
    notes,
    packingCharge: requestedPackingCharge,
    overrideStock,
    overrideReason,
    userRole,
    userId,
  } = args;

  // Student must belong to the company and be active.
  const student = await prisma.student.findFirst({
    where: { id: studentId, companyId, isActive: true },
    include: { company: true },
  });

  if (!student) {
    throw Object.assign(
      new Error('Student not found in this company'),
      { status: 400 },
    );
  }

  if (!student.company.isActive) {
    throw Object.assign(
      new Error('Company is inactive'),
      { status: 400 },
    );
  }

  // Merge duplicate sale lines.
  // For duplicate item IDs, the last supplied marketPrice override wins.
  const merged = new Map<
    string,
    { quantity: number; marketPrice?: number | null }
  >();

  for (const line of items) {
    const prev = merged.get(line.itemId);

    merged.set(line.itemId, {
      quantity: (prev?.quantity ?? 0) + line.quantity,
      marketPrice:
        line.marketPrice !== undefined
          ? line.marketPrice
          : prev?.marketPrice,
    });
  }

  const itemIds = [...merged.keys()];

  const itemRecords = await prisma.item.findMany({
    where: {
      id: { in: itemIds },
      isActive: true,
    },
    include: { inventory: true },
  });

  if (itemRecords.length !== itemIds.length) {
    throw Object.assign(
      new Error('One or more items are invalid or inactive'),
      { status: 400 },
    );
  }

  // Enforce Student Billing eligibility on the backend.
  const studentBillingDisabled =
    getStudentBillingDisabledItems(itemRecords);

  if (studentBillingDisabled.length > 0) {
    const skus = studentBillingDisabled
      .map((item) => item.sku)
      .join(', ');

    throw Object.assign(
      new Error(`Items are disabled for Student Billing: ${skus}`),
      { status: 400 },
    );
  }

  // Check available stock against merged requested quantities.
  const requestedQuantities = new Map(
    [...merged.entries()].map(([itemId, line]) => [
      itemId,
      line.quantity,
    ]),
  );

  const shortages = getStockShortages(
    itemRecords,
    requestedQuantities,
  );

  if (shortages.length > 0 && !overrideStock) {
    throw Object.assign(
      new Error('Insufficient stock'),
      {
        status: 409,
        shortages,
      },
    );
  }

  if (overrideStock && !overrideReason) {
    throw Object.assign(
      new Error('Override reason is required'),
      { status: 400 },
    );
  }

  if (
    overrideStock &&
    userRole !== 'superadmin' &&
    userRole !== 'admin'
  ) {
    throw Object.assign(
      new Error('Only admin or superadmin may override stock'),
      { status: 403 },
    );
  }

  // Packing configuration comes from the student's company.
  // The client cannot decide whether packing is enabled.
  let finalPackingCharge = 0;

  if (student.company.packingChargeEnabled) {
    finalPackingCharge = Math.round(
      (
        requestedPackingCharge ??
        Number(student.company.packingCharge)
      ) * 100,
    ) / 100;
  } else if (
    requestedPackingCharge !== undefined &&
    requestedPackingCharge !== 0
  ) {
    throw Object.assign(
      new Error('Packing charge is disabled for this company'),
      { status: 400 },
    );
  }

  // Calculate sale totals using the shared tested calculation helper.
  const saleTotals = calculateSaleTotals(
    itemRecords.map((item) => ({
      unitPrice: Number(item.sellingPrice),
      quantity: merged.get(item.id)!.quantity,
    })),
    finalPackingCharge,
  );

  const { subtotal, grandTotal } = saleTotals;

  const lines = itemRecords.map((item, index) => {
    const quantity = merged.get(item.id)!.quantity;
    const unitPrice = Number(item.sellingPrice);
    const unitCost = Number(item.costPrice);

    const overrideMp = merged.get(item.id)?.marketPrice;

    const unitMarketPrice: number | null =
      overrideMp !== undefined && overrideMp !== null
        ? Number(overrideMp)
        : item.marketPrice != null
          ? Number(item.marketPrice)
          : null;

    return {
      itemId: item.id,
      quantity,
      unitPrice,
      unitCost,
      unitMarketPrice,
      lineTotal: saleTotals.lineTotals[index],
    };
  });

  // All sale, inventory, stock movement and audit changes remain
  // inside the same database transaction.
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(hashtext(${student.company.code}))::text
    `;

    const saleNumber = await nextSaleNumber(
      student.company.code,
      tx,
    );

    const sale = await tx.sale.create({
      data: {
        saleNumber,
        companyId,
        studentId,
        createdBy: userId,
        status: 'completed',
        subtotal,
        packingCharge: finalPackingCharge,
        grandTotal,
        notes,
        completedAt: new Date(),
        items: {
          create: lines.map((line) => ({
            itemId: line.itemId,
            quantity: line.quantity,
            unitCost: line.unitCost,
            unitPrice: line.unitPrice,
            unitMarketPrice: toNullableDecimal(
              line.unitMarketPrice,
            ),
            lineTotal: line.lineTotal,
          })),
        },
      },
      include: {
        items: { include: { item: true } },
        student: { include: { company: true } },
        creator: true,
      },
    });

    for (const line of lines) {
      const stockUpdate = await tx.inventory.updateMany({
        where: overrideStock
          ? { itemId: line.itemId }
          : {
              itemId: line.itemId,
              quantity: { gte: line.quantity },
            },
        data: {
          quantity: { decrement: line.quantity },
        },
      });

      // Protect against stock changing after the initial stock check.
      if (stockUpdate.count === 0 && !overrideStock) {
        const inventory = await tx.inventory.findUnique({
          where: { itemId: line.itemId },
        });

        const item = itemRecords.find(
          (record) => record.id === line.itemId,
        )!;

        throw Object.assign(
          new Error('Insufficient stock'),
          {
            status: 409,
            shortages: [
              {
                itemId: item.id,
                sku: item.sku,
                nameEn: item.nameEn,
                nameSi: item.nameSi,
                available: inventory?.quantity ?? 0,
                requested: line.quantity,
              },
            ],
          },
        );
      }

      const inv = await tx.inventory.findUniqueOrThrow({
        where: { itemId: line.itemId },
      });

      await tx.stockMovement.create({
        data: {
          itemId: line.itemId,
          quantityDelta: -line.quantity,
          reason: 'sale',
          referenceId: sale.id,
          createdBy: userId,
        },
      });

      if (inv.quantity <= inv.lowStockThreshold) {
        const existing = await tx.stockAlert.findFirst({
          where: {
            itemId: line.itemId,
            resolvedAt: null,
          },
        });

        if (!existing) {
          await tx.stockAlert.create({
            data: {
              itemId: line.itemId,
              quantityAtAlert: inv.quantity,
              thresholdAtAlert: inv.lowStockThreshold,
            },
          });
        }
      }
    }

    await tx.auditLog.create({
      data: {
        userId,
        action: overrideStock
          ? 'sale.created_override'
          : 'sale.created',
        entityType: 'sale',
        entityId: sale.id,
        details: {
          saleNumber,
          grandTotal,
          packingCharge: finalPackingCharge,
          override: overrideStock,
          overrideReason: overrideReason ?? null,
        },
      },
    });

    return sale;
  });
}

// ---- create sale for existing student ----

router.post(
  '/',
  validate(CreateSaleSchema),
  authorizeCompany('sales:create', (req) =>
    (req.body as any).companyId
  ),
  async (req: AuthRequest, res, next) => {
    try {
      const {
        companyId,
        studentId,
        items,
        notes,
        packingCharge,
        overrideStock,
        overrideReason,
      } = req.body;

      const sale = await runSale({
        companyId,
        studentId,
        items,
        notes,
        packingCharge,
        overrideStock,
        overrideReason,
        userRole: req.user!.role,
        userId: req.user!.id,
      });

      res.status(201).json(sale);
    } catch (e: any) {
      if (e.status && e.shortages) {
        return res.status(e.status).json({
          error: e.message,
          shortages: e.shortages,
        });
      }

      if (e.status) {
        return res.status(e.status).json({ error: e.message });
      }

      next(e);
    }
  },
);

// ---- create sale + student in one request ----

router.post(
  '/with-student',
  validate(CreateSaleWithStudentSchema),
  authorizeCompany('sales:create', (req) =>
    (req.body as any).companyId
  ),
  async (req: AuthRequest, res, next) => {
    try {
      const {
        companyId,
        student,
        items,
        notes,
        packingCharge,
        overrideStock,
        overrideReason,
      } = req.body;

      let studentId: string;

      if (student.mode === 'existing') {
        studentId = student.studentId;
      } else {
        // Creating a sale does not automatically grant permission
        // to create a new student in that company.
        const canCreateStudent = await hasCompanyPermission({
          userId: req.user!.id,
          role: req.user!.role,
          companyId,
          permission: 'students:edit',
        });

        if (!canCreateStudent) {
          return res.status(403).json({
            error: 'You do not have permission to create students in this company',
          });
        }

        const company = await prisma.company.findUnique({
          where: { id: companyId },
        });

        if (!company) {
          throw Object.assign(
            new Error('Company not found'),
            { status: 400 },
          );
        }

        if (!company.isActive) {
          throw Object.assign(
            new Error('Company is inactive'),
            { status: 400 },
          );
        }

        let created;

        try {
          created = await prisma.student.create({
            data: {
              companyId,
              studentNumber: student.studentNumber,
              barcode: student.barcode,
              fullName: student.fullName || '',
              phone: student.phone || null,
              email: student.email || null,
              address: student.address || null,
              notes: student.notes || null,
            },
          });
        } catch (e: any) {
          if (e.code === 'P2002') {
            return res.status(409).json({
              error: 'Student number or barcode already exists for this company.',
            });
          }

          throw e;
        }

        studentId = created.id;
      }

      let sale;

      try {
        sale = await runSale({
          companyId,
          studentId,
          items,
          notes,
          packingCharge,
          overrideStock,
          overrideReason,
          userRole: req.user!.role,
          userId: req.user!.id,
        });
      } catch (e: any) {
        if (student.mode === 'new') {
          await prisma.student
            .delete({ where: { id: studentId } })
            .catch(() => {});
        }

        if (e.status && e.shortages) {
          return res.status(e.status).json({
            error: e.message,
            shortages: e.shortages,
          });
        }

        if (e.status) {
          return res.status(e.status).json({ error: e.message });
        }

        throw e;
      }

      res.status(201).json(sale);
    } catch (e) {
      next(e);
    }
  },
);

// ---- list / get / void ----

router.get(
  '/',
  validate(SalesSearchSchema, 'query'),
  authorizeCompany('students:view', (req) =>
    (req.query as any).companyId
  ),
  async (req: AuthRequest, res) => {
    const { companyId, studentId, status, limit, offset } =
      SalesSearchSchema.parse(req.query);

    const where: Prisma.SaleWhereInput = {
      companyId,
      ...(studentId ? { studentId } : {}),
      ...(status === 'all' ? {} : { status }),
    };

    const [sales, total, statusGroups] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          student: { include: { company: true } },
          items: { include: { item: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        skip: offset,
      }),
      prisma.sale.count({ where }),
      prisma.sale.groupBy({
        by: ['status'],
        where: {
          companyId,
          ...(studentId ? { studentId } : {}),
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
      }),
    ]);

    const counts = {
      all: statusGroups.reduce((totalCount, group) => totalCount + group._count._all, 0),
      completed: statusGroups.find((group) => group.status === 'completed')?._count._all ?? 0,
      void: statusGroups.find((group) => group.status === 'void')?._count._all ?? 0,
    };
    const completedValue =
      statusGroups.find((group) => group.status === 'completed')?._sum.grandTotal?.toString() ?? '0.00';

    const canEdit = await hasCompanyPermission({
      userId: req.user!.id,
      role: req.user!.role,
      companyId,
      permission: 'sales:edit',
    });

    res.json({
      items: sales.map((sale) => ({ ...sale, canEdit })),
      total,
      limit,
      offset,
      counts,
      completedValue,
    });
  },
);

router.patch(
  '/:id',
  validate(SaleIdSchema, 'params'),
  validate(UpdateSaleSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const saleForAccess = await prisma.sale.findUnique({
        where: { id: req.params.id },
        select: { companyId: true },
      });

      if (!saleForAccess) {
        return res.status(404).json({ error: 'Not found' });
      }

      const allowed = await hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId: saleForAccess.companyId,
        permission: 'sales:edit',
      });

      if (!allowed) {
        return res.status(403).json({
          error: 'You do not have permission to edit this sale',
        });
      }

      const updatedSale = await prisma.$transaction(async (tx) => {
        const existing = await lockSaleForUpdate(tx, req.params.id);

        if (!existing) {
          throw Object.assign(new Error('Sale not found'), { status: 404 });
        }

        assertSaleEditAllowed(
          existing.status,
          getSaleEditRevision(existing),
          req.body.expectedRevision,
        );

        if (existing.student.companyId !== existing.companyId) {
          throw Object.assign(
            new Error('Sale and student company relationship is invalid'),
            { status: 409 },
          );
        }

        const nextStudentNumber =
          req.body.studentNumber ?? existing.student.studentNumber;
        const nextBarcode =
          req.body.barcode !== undefined
            ? req.body.barcode || null
            : existing.student.barcode;
        const nextFullName = req.body.fullName ?? existing.student.fullName;
        const nextNotes =
          req.body.notes !== undefined ? req.body.notes : existing.notes;
        const requestedPackingCharge =
          req.body.packingCharge ?? Number(existing.packingCharge);

        if (
          !existing.company.packingChargeEnabled &&
          requestedPackingCharge !== 0
        ) {
          throw Object.assign(
            new Error('Packing charge is disabled for this company'),
            { status: 400 },
          );
        }

        await assertStudentIdentityAvailable(tx, {
          companyId: existing.companyId,
          studentId: existing.studentId,
          studentNumber: nextStudentNumber,
          barcode: nextBarcode,
        });

        const requestedLines =
          req.body.items ??
          existing.items.map((line) => ({
            itemId: line.itemId,
            quantity: line.quantity,
            unitPrice: Number(line.unitPrice),
          }));
        const parsedLines = z.array(UpdateSaleItemSchema).min(1).safeParse(requestedLines);
        if (!parsedLines.success) {
          throw Object.assign(new Error('One or more sale item lines are invalid'), {
            status: 400,
          });
        }
        const merged = new Map<
          string,
          { quantity: number; unitPrice: number; marketPrice?: number | null }
        >();

        for (const line of parsedLines.data) {
          const previous = merged.get(line.itemId);
          const quantity = (previous?.quantity ?? 0) + line.quantity;
          if (!Number.isSafeInteger(quantity)) {
            throw Object.assign(new Error('Combined item quantity is too large'), {
              status: 400,
            });
          }
          merged.set(line.itemId, {
            quantity,
            unitPrice: line.unitPrice,
            marketPrice:
              line.marketPrice !== undefined
                ? line.marketPrice
                : previous?.marketPrice,
          });
        }

        const itemIds = [...merged.keys()].sort();
        const itemRecords = await tx.item.findMany({
          where: { id: { in: itemIds }, isActive: true },
          include: { inventory: true },
        });

        if (itemRecords.length !== itemIds.length) {
          throw Object.assign(
            new Error('One or more items are invalid or inactive'),
            { status: 400 },
          );
        }

        const studentBillingDisabled =
          getStudentBillingDisabledItems(itemRecords);
        if (studentBillingDisabled.length > 0) {
          const skus = studentBillingDisabled
            .map((item) => item.sku)
            .join(', ');
          throw Object.assign(
            new Error(`Items are disabled for Student Billing: ${skus}`),
            { status: 400 },
          );
        }

        const itemById = new Map(itemRecords.map((item) => [item.id, item]));
        const existingItemById = new Map(
          existing.items.map((line) => [line.itemId, line]),
        );
        const finalLines = itemIds.map((itemId) => {
          const item = itemById.get(itemId)!;
          const selected = merged.get(itemId)!;
          return {
            ...resolveSaleEditItemSnapshot(
              item,
              selected,
              existingItemById.get(itemId),
            ),
            quantity: selected.quantity,
          };
        });
        const totals = calculateSaleTotals(
          finalLines.map(({ unitPrice, quantity }) => ({ unitPrice, quantity })),
          requestedPackingCharge,
        );

        if (
          !Number.isFinite(totals.subtotal) ||
          totals.subtotal > 9999999999.99 ||
          totals.grandTotal > 9999999999.99
        ) {
          throw Object.assign(new Error('Sale total exceeds the supported limit'), {
            status: 400,
          });
        }

        const oldItems = existing.items.map(({ itemId, quantity }) => ({
          itemId,
          quantity,
        }));
        const newItems = finalLines.map(({ itemId, quantity }) => ({
          itemId,
          quantity,
        }));
        const adjustments = getSaleEditInventoryAdjustments(oldItems, newItems);
        return persistSaleEdit(tx, {
          saleId: existing.id,
          studentId: existing.studentId,
          saleNumber: existing.saleNumber,
          userId: req.user!.id,
          student: {
            studentNumber: nextStudentNumber,
            barcode: nextBarcode,
            fullName: nextFullName,
          },
          sale: {
            subtotal: totals.subtotal,
            packingCharge: requestedPackingCharge,
            grandTotal: totals.grandTotal,
            notes: nextNotes,
          },
          lines: finalLines.map((line, index) => ({
            ...line,
            lineTotal: totals.lineTotals[index],
          })),
          adjustments,
          itemById,
          auditDetails: {
            saleNumber: existing.saleNumber,
            before: {
              studentNumber: existing.student.studentNumber,
              barcode: existing.student.barcode,
              fullName: existing.student.fullName,
              notes: existing.notes,
              packingCharge: Number(existing.packingCharge),
              subtotal: Number(existing.subtotal),
              grandTotal: Number(existing.grandTotal),
              items: existing.items.map((line) => ({
                itemId: line.itemId,
                quantity: line.quantity,
                unitCost: Number(line.unitCost),
                unitMarketPrice: line.unitMarketPrice == null
                  ? null
                  : Number(line.unitMarketPrice),
                unitPrice: Number(line.unitPrice),
                lineTotal: Number(line.lineTotal),
              })),
            },
            after: {
              studentNumber: nextStudentNumber,
              barcode: nextBarcode,
              fullName: nextFullName,
              notes: nextNotes,
              packingCharge: requestedPackingCharge,
              subtotal: totals.subtotal,
              grandTotal: totals.grandTotal,
              items: finalLines.map((line, index) => ({
                itemId: line.itemId,
                quantity: line.quantity,
                unitCost: line.unitCost,
                unitMarketPrice: line.unitMarketPrice,
                unitPrice: line.unitPrice,
                lineTotal: totals.lineTotals[index],
              })),
            },
          },
        });
      });

      res.json(updatedSale);
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'status' in error) {
        const status = Number(error.status);
        const message = error instanceof Error ? error.message : 'Sale edit failed';
        if ('shortages' in error) {
          return res.status(status).json({ error: message, shortages: error.shortages });
        }
        return res.status(status).json({ error: message });
      }

      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        return res.status(409).json({
          error: 'Student number or barcode already exists in this company.',
        });
      }

      next(error);
    }
  },
);

router.get(
  '/:id/edit-items',
  validate(SaleIdSchema, 'params'),
  async (req: AuthRequest, res) => {
    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      select: { companyId: true, status: true },
    });

    if (!sale) {
      return res.status(404).json({ error: 'Not found' });
    }

    const allowed = await hasCompanyPermission({
      userId: req.user!.id,
      role: req.user!.role,
      companyId: sale.companyId,
      permission: 'sales:edit',
    });
    if (!allowed) {
      return res.status(403).json({
        error: 'You do not have permission to edit this sale',
      });
    }
    if (sale.status === 'void') {
      return res.status(400).json({ error: 'Voided sales cannot be edited' });
    }

    const items = await prisma.item.findMany({
      where: { isActive: true },
      include: { inventory: true },
      orderBy: { nameSi: 'asc' },
      take: 500,
    });
    res.json(items);
  },
);

router.get(
  '/:id',
  validate(SaleIdSchema, 'params'),
  async (req: AuthRequest, res) => {
    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      include: {
        student: { include: { company: true } },
        items: { include: { item: true } },
        creator: true,
      },
    });

    if (!sale) {
      return res.status(404).json({ error: 'Not found' });
    }

    const allowed = await hasCompanyPermission({
      userId: req.user!.id,
      role: req.user!.role,
      companyId: sale.companyId,
      permission: 'students:view',
    });

    if (!allowed) {
      return res.status(403).json({
        error: 'You do not have permission to access this sale',
      });
    }

    const canEdit = await hasCompanyPermission({
      userId: req.user!.id,
      role: req.user!.role,
      companyId: sale.companyId,
      permission: 'sales:edit',
    });

    res.json({
      ...sale,
      canEdit,
      editVersion: getSaleEditRevision(sale),
    });
  },
);

router.post(
  '/:id/void',
  validate(SaleIdSchema, 'params'),
  async (req: AuthRequest, res, next) => {
    const reason = (req.body?.reason as string | undefined)?.trim();

    if (!reason) {
      return res.status(400).json({
        error: 'Void reason is required',
      });
    }

    const userId = req.user!.id;

    const saleForAccess = await prisma.sale.findUnique({
      where: { id: req.params.id },
      select: { companyId: true },
    });

    if (!saleForAccess) {
      return res.status(404).json({ error: 'Not found' });
    }

    const allowed = await hasCompanyPermission({
      userId,
      role: req.user!.role,
      companyId: saleForAccess.companyId,
      permission: 'sales:void',
    });

    if (!allowed) {
      return res.status(403).json({
        error: 'You do not have permission to void this sale',
      });
    }

    try {
      await prisma.$transaction(async (tx) => {
        await voidSaleInTransaction(tx, {
          saleId: req.params.id,
          userId,
          reason,
        });
      });

      res.json({ ok: true });
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'status' in error) {
        return res.status(Number(error.status)).json({
          error: error instanceof Error ? error.message : 'Unable to void sale',
        });
      }
      next(error);
    }
  },
);

// ---- GET /:id/pdf — download a bill as PDF ----

router.get(
  '/:id/pdf',
  validate(SaleIdSchema, 'params'),
  async (req: AuthRequest, res, next) => {
    try {
      const sale = await prisma.sale.findUnique({
        where: { id: req.params.id },
        select: { companyId: true },
      });

      if (!sale) {
        return res.status(404).json({
          error: 'Sale not found',
        });
      }

      const allowed = await hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId: sale.companyId,
        permission: 'students:view',
      });

      if (!allowed) {
        return res.status(403).json({
          error: 'You do not have permission to access this bill',
        });
      }

      const { buildBillPdf } = await import('./bill-pdf.js');
      const result = await buildBillPdf(req.params.id);

      if (!result) {
        return res.status(404).json({
          error: 'Sale not found',
        });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`,
      );
      res.setHeader(
        'Content-Length',
        String(result.buffer.length),
      );

      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  },
);

export default router;
