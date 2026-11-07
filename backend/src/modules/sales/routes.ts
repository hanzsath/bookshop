import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

// ---- shared helpers ----

// A. REMOVED: getPackingCharge() — company-specific config now used per sale.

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
    if (!isNaN(n)) nextSeq = n + 1;
  }
  return `${prefix}${String(nextSeq).padStart(5, '0')}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
  // optional MRP override; when omitted, we snapshot item.marketPrice.
  marketPrice: z.coerce.number().min(0).optional().nullable(),
});

const BaseSaleSchema = z.object({
  companyId: z.string().uuid(),
  items: z.array(SaleLineSchema).min(1),
  notes: z.string().optional().nullable(),
  overrideStock: z.boolean().optional().default(false),
  overrideReason: z.string().optional(),

  // B. Cashier's optional packing amount (0 allowed; 2dp max; ≤ 100k)
  packingCharge: z.coerce.number()
    .finite()
    .min(0)
    .max(100000)
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-8, {
      message: 'Packing charge must have no more than 2 decimal places',
    })
    .optional(),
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
      studentNumber: z.string().min(1).max(50),
      fullName: z.string().min(1).max(200),
      phone: z.string().max(30).optional().nullable(),
      email: z.string().email().max(254).optional().nullable().or(z.literal('')),
      address: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    }),
  ]),
});

// ---- internal: run sale in transaction ----

interface RunSaleArgs {
  companyId: string;
  studentId: string;
  items: { itemId: string; quantity: number; marketPrice?: number | null }[];
  notes?: string | null;
  packingCharge?: number;   // C. cashier's optional override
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

  // Student belongs to company
  const student = await prisma.student.findFirst({
    where: { id: studentId, companyId, isActive: true },
    include: { company: true },
  });
  if (!student) throw Object.assign(new Error('Student not found in this company'), { status: 400 });
  if (!student.company.isActive) throw Object.assign(new Error('Company is inactive'), { status: 400 });

  // Merge duplicate lines.
  // Also capture the per-line MRP override (last one wins for duplicates).
  const merged = new Map<string, { quantity: number; marketPrice?: number | null }>();
  for (const line of items) {
    const prev = merged.get(line.itemId);
    merged.set(line.itemId, {
      quantity: (prev?.quantity ?? 0) + line.quantity,
      marketPrice:
        line.marketPrice !== undefined ? line.marketPrice : prev?.marketPrice,
    });
  }

  const itemIds = [...merged.keys()];
  const itemRecords = await prisma.item.findMany({
    where: { id: { in: itemIds }, isActive: true },
    include: { inventory: true },
  });
  if (itemRecords.length !== itemIds.length) {
    throw Object.assign(new Error('One or more items are invalid or inactive'), { status: 400 });
  }

  const studentBillingDisabled = itemRecords.filter(
    (item) => !item.studentBillingEnabled,
  );
  if (studentBillingDisabled.length > 0) {
    const skus = studentBillingDisabled.map((item) => item.sku).join(', ');
    throw Object.assign(
      new Error(`Items are disabled for Student Billing: ${skus}`),
      { status: 400 },
    );
  }

  // Stock check
  const shortages = itemRecords.filter(
    (it) => (it.inventory?.quantity ?? 0) < (merged.get(it.id)?.quantity ?? 0)
  );
  if (shortages.length > 0 && !overrideStock) {
    throw Object.assign(new Error('Insufficient stock'), {
      status: 409,
      shortages: shortages.map((it) => ({
        itemId: it.id,
        sku: it.sku,
        nameEn: it.nameEn,
        nameSi: it.nameSi,
        available: it.inventory?.quantity ?? 0,
        requested: merged.get(it.id)?.quantity,
      })),
    });
  }
  if (overrideStock && !overrideReason) {
    throw Object.assign(new Error('Override reason is required'), { status: 400 });
  }
  if (overrideStock && userRole !== 'superadmin' && userRole !== 'admin') {
    throw Object.assign(new Error('Only admin or superadmin may override stock'), { status: 403 });
  }

  // D. Packing config comes from the student's company (DB source of truth).
  // Never trust the client to determine whether packing is enabled.
  let packingCharge = 0;

  if (student.company.packingChargeEnabled) {
    packingCharge = round2(
      requestedPackingCharge ?? Number(student.company.packingCharge)
    );
  } else if (requestedPackingCharge !== undefined && requestedPackingCharge !== 0) {
    throw Object.assign(
      new Error('Packing charge is disabled for this company'),
      { status: 400 }
    );
  }

  // Totals
  let subtotal = 0;
  const lines = itemRecords.map((it) => {
    const quantity = merged.get(it.id)!.quantity;
    const unitPrice = Number(it.sellingPrice);
    const unitCost = Number(it.costPrice);
    // Use override if provided, else snapshot the item's current MRP
    const overrideMp = merged.get(it.id)?.marketPrice;
    const unitMarketPrice: number | null =
      overrideMp !== undefined && overrideMp !== null
        ? Number(overrideMp)
        : it.marketPrice != null
          ? Number(it.marketPrice)
          : null;
    const lineTotal = round2(unitPrice * quantity);
    subtotal = round2(subtotal + lineTotal);
    return { itemId: it.id, quantity, unitPrice, unitCost, unitMarketPrice, lineTotal };
  });
  const grandTotal = round2(subtotal + packingCharge);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${student.company.code}))`;
    const saleNumber = await nextSaleNumber(student.company.code, tx);

    const sale = await tx.sale.create({
      data: {
        saleNumber,
        companyId,
        studentId,
        createdBy: userId,
        status: 'completed',
        subtotal,
        packingCharge,
        grandTotal,
        notes,
        completedAt: new Date(),
        items: {
          create: lines.map((l) => ({
            itemId: l.itemId,
            quantity: l.quantity,
            unitCost: l.unitCost,
            unitPrice: l.unitPrice,
            unitMarketPrice: toNullableDecimal(l.unitMarketPrice),
            lineTotal: l.lineTotal,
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
          : { itemId: line.itemId, quantity: { gte: line.quantity } },
        data: { quantity: { decrement: line.quantity } },
      });

      if (stockUpdate.count === 0 && !overrideStock) {
        const inventory = await tx.inventory.findUnique({
          where: { itemId: line.itemId },
        });
        const item = itemRecords.find((record) => record.id === line.itemId)!;

        throw Object.assign(new Error('Insufficient stock'), {
          status: 409,
          shortages: [{
            itemId: item.id,
            sku: item.sku,
            nameEn: item.nameEn,
            nameSi: item.nameSi,
            available: inventory?.quantity ?? 0,
            requested: line.quantity,
          }],
        });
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
          where: { itemId: line.itemId, resolvedAt: null },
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
        action: overrideStock ? 'sale.created_override' : 'sale.created',
        entityType: 'sale',
        entityId: sale.id,
        details: {
          saleNumber,
          grandTotal,
          packingCharge,   // snapshot in audit for traceability
          override: overrideStock,
          overrideReason: overrideReason ?? null,
        },
      },
    });

    return sale;
  });
}

// ---- create sale for existing student ----

router.post('/', authorize('sales:create'), validate(CreateSaleSchema), async (req: AuthRequest, res, next) => {
  try {
    // E. destructure packingCharge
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
      return res.status(e.status).json({ error: e.message, shortages: e.shortages });
    }
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// ---- create sale + student in one transaction ----

router.post('/with-student', authorize('sales:create'), validate(CreateSaleWithStudentSchema), async (req: AuthRequest, res, next) => {
  try {
    // E. destructure packingCharge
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
      const company = await prisma.company.findUnique({ where: { id: companyId } });
      if (!company) throw Object.assign(new Error('Company not found'), { status: 400 });
      if (!company.isActive) throw Object.assign(new Error('Company is inactive'), { status: 400 });

      let created;
      try {
        created = await prisma.student.create({
          data: {
            companyId,
            studentNumber: student.studentNumber,
            fullName: student.fullName,
            phone: student.phone || null,
            email: student.email || null,
            address: student.address || null,
            notes: student.notes || null,
          },
        });
      } catch (e: any) {
        if (e.code === 'P2002') {
          return res.status(409).json({ error: 'Student number already exists for this company' });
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
        await prisma.student.delete({ where: { id: studentId } }).catch(() => {});
      }
      if (e.status && e.shortages) {
        return res.status(e.status).json({ error: e.message, shortages: e.shortages });
      }
      if (e.status) return res.status(e.status).json({ error: e.message });
      throw e;
    }

    res.status(201).json(sale);
  } catch (e) {
    next(e);
  }
});

// ---- list / get / void (unchanged shape) ----

router.get('/', authorize('students:view'), async (req, res) => {
  const companyId = req.query.companyId as string | undefined;
  const studentId = req.query.studentId as string | undefined;
  const sales = await prisma.sale.findMany({
    where: {
      ...(companyId ? { companyId } : {}),
      ...(studentId ? { studentId } : {}),
    },
    include: {
      student: { include: { company: true } },
      items: { include: { item: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json(sales);
});

router.get('/:id', authorize('students:view'), async (req, res) => {
  const sale = await prisma.sale.findUnique({
    where: { id: req.params.id },
    include: {
      student: { include: { company: true } },
      items: { include: { item: true } },
      creator: true,
    },
  });
  if (!sale) return res.status(404).json({ error: 'Not found' });
  res.json(sale);
});

router.post('/:id/void', authorize('sales:void'), async (req: AuthRequest, res) => {
  const reason = (req.body?.reason as string | undefined)?.trim();
  if (!reason) return res.status(400).json({ error: 'Void reason is required' });
  const userId = req.user!.id;

  const sale = await prisma.sale.findUnique({
    where: { id: req.params.id },
    include: { items: true },
  });
  if (!sale) return res.status(404).json({ error: 'Not found' });
  if (sale.status === 'void') return res.status(400).json({ error: 'Already voided' });
  if (sale.status !== 'completed') return res.status(400).json({ error: 'Only completed sales can be voided' });

  await prisma.$transaction(async (tx) => {
    for (const line of sale.items) {
      await tx.inventory.update({
        where: { itemId: line.itemId },
        data: { quantity: { increment: line.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          itemId: line.itemId,
          quantityDelta: line.quantity,
          reason: 'void_reversal',
          referenceId: sale.id,
          createdBy: userId,
        },
      });
    }
    await tx.sale.update({
      where: { id: sale.id },
      data: { status: 'void', voidedAt: new Date(), voidedBy: userId, voidReason: reason },
    });
    await tx.auditLog.create({
      data: { userId, action: 'sale.voided', entityType: 'sale', entityId: sale.id, details: { reason } },
    });
  });

  res.json({ ok: true });
});

// ============================================================
// GET /:id/pdf — download a bill as PDF
// ============================================================
router.get('/:id/pdf', authorize('students:view'), async (req, res, next) => {
  try {
    const { buildBillPdf } = await import('./bill-pdf.js');
    const result = await buildBillPdf(req.params.id);

    if (!result) {
      return res.status(404).json({ error: 'Sale not found' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`
    );
    res.setHeader('Content-Length', String(result.buffer.length));
    res.send(result.buffer);
  } catch (e) {
    next(e);
  }
});

export default router;
