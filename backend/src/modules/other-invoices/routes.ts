import { syncStockAlert } from '../stock/sync-stock-alert.js';
import { Router } from 'express';
import { createWriteStream, type WriteStream } from 'node:fs';
import { finished } from 'node:stream/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { logRequestError } from '../../middleware/error-handler.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { PaginationQuerySchema } from '../../lib/pagination.js';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';
import { reportExportConcurrencyLimit } from '../../lib/request-concurrency.js';
import {
  getOtherInvoiceRevision,
  getOtherInvoiceStockAdjustments,
} from './edit-rules.js';
import {
  OtherInvoiceExcelExportQuerySchema,
  OtherInvoiceBulkExcelQuerySchema,
  OtherInvoicePdfExportQuerySchema,
  OTHER_INVOICE_BULK_PAGE_SIZE,
  assertOtherInvoiceBulkResultWithinLimits,
  buildOtherInvoiceBulkWhere,
  otherInvoiceBulkDownloadHeaders,
  safeOtherInvoiceBulkFilename,
} from './export-rules.js';
import { writeOtherInvoiceBulkWorkbook } from './bulk-excel.js';
import type { BulkInvoiceLine, BulkInvoiceSummary } from './bulk-excel.js';
import { hasRequiredBankDetails, invoiceBankDetailsSnapshot } from './document-data.js';
import { sortHandOverItemsBySku } from '../exports/hand-over-items.js';
import { MaintenanceActiveError, withMaintenanceProtectedTransaction } from '../maintenance/maintenance-transactions.js';

const router = Router();

router.use(authenticate);

const OtherInvoiceResponseFields = {
  id: true,
  invoiceNumber: true,
  customerName: true,
  outletAddress: true,
  customerPhone: true,
  invoiceDate: true,
  subtotal: true,
  discountPercent: true,
  discountAmount: true,
  packingCharge: true,
  grandTotal: true,
  status: true,
  businessName: true,
  businessAddress: true,
  businessSalesPersonName: true,
  businessEmail: true,
  businessBankName: true,
  businessBankAccountHolderName: true,
  businessBankAccountNumber: true,
  businessBankBranch: true,
  businessPhone: true,
  createdBy: true,
  createdAt: true,
  voidedAt: true,
  voidedBy: true,
  voidReason: true,
} satisfies Prisma.OtherInvoiceSelect;

class InvoiceError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'InvoiceError';
  }
}

const optionalText = (max: number) =>
  z.string().trim().max(max).nullish().transform((value) => value || null);

function hasAtMostTwoDecimalPlaces(value: number): boolean {
  const [coefficient, exponentText] = value.toString().toLowerCase().split('e');
  const fractionalDigits = coefficient.split('.')[1]?.length ?? 0;
  const exponent = exponentText ? Number(exponentText) : 0;

  return fractionalDigits - exponent <= 2;
}

function mergeInvoiceQuantities(
  lines: CreateOtherInvoiceInput['items'],
): Map<string, number> {
  const quantities = new Map<string, number>();

  for (const line of lines) {
    const quantity = (quantities.get(line.itemId) ?? 0) + line.quantity;
    if (!Number.isSafeInteger(quantity) || quantity > 1000000) {
      throw new InvoiceError('Combined item quantity is too large', 400);
    }
    quantities.set(line.itemId, quantity);
  }

  return quantities;
}

export const CreateOtherInvoiceSchema = z.object({
  customerName: optionalText(200),
  outletAddress: optionalText(1000),
  customerPhone: optionalText(30),

  invoiceDate: z.string().regex(
    /^\d{4}-\d{2}-\d{2}$/,
    'Invoice date must use YYYY-MM-DD format',
  ).refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'Invalid invoice date'),

  discountPercent: z.number().finite().min(0).max(100)
    .refine(hasAtMostTwoDecimalPlaces, {
      message: 'Discount percentage supports up to two decimal places',
    })
    .default(0),

  packingCharge: z.number().finite().min(0)
    .refine(hasAtMostTwoDecimalPlaces, {
      message: 'Packing charge supports up to two decimal places',
    })
    .default(0),

  includeBankDetails: z.boolean().default(false),

  items: z.array(
    z.object({
      itemId: z.string().uuid(),
      quantity: z.number().int().positive().max(1000000),
    }),
  ).min(1).max(200),
});

type CreateOtherInvoiceInput = z.infer<typeof CreateOtherInvoiceSchema>;


const OtherInvoiceSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['all', 'completed', 'void']).default('all'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).merge(PaginationQuerySchema).refine((value) => {
  const validDate = (input?: string) => {
    if (!input) return true;

    const [year, month, day] = input.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  };

  if (!validDate(value.from) || !validDate(value.to)) return false;
  if (value.from && value.to && value.from > value.to) return false;

  return true;
}, {
  message: 'Invalid invoice date range',
});

const OtherInvoiceIdSchema = z.object({
  id: z.string().uuid(),
});

const UpdateOtherInvoiceSchema = CreateOtherInvoiceSchema.extend({
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
});

async function* iterateBulkInvoiceSummaries(
  tx: Prisma.TransactionClient,
  where: Prisma.OtherInvoiceWhereInput,
): AsyncGenerator<BulkInvoiceSummary> {
  let cursor: string | undefined;
  while (true) {
    const page = await tx.otherInvoice.findMany({
      where,
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDate: true,
        status: true,
        customerName: true,
        subtotal: true,
        discountPercent: true,
        discountAmount: true,
        packingCharge: true,
        grandTotal: true,
      },
      orderBy: [{ invoiceDate: 'asc' }, { id: 'asc' }],
      take: OTHER_INVOICE_BULK_PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    for (const invoice of page) yield invoice;
    if (page.length < OTHER_INVOICE_BULK_PAGE_SIZE) return;
    cursor = page[page.length - 1].id;
  }
}

async function* iterateBulkInvoiceLines(
  tx: Prisma.TransactionClient,
  where: Prisma.OtherInvoiceWhereInput,
): AsyncGenerator<BulkInvoiceLine> {
  let cursor: string | undefined;
  while (true) {
    const page = await tx.otherInvoiceItem.findMany({
      where: { invoice: { is: where } },
      select: {
        id: true,
        skuSnapshot: true,
        nameEnSnapshot: true,
        nameSiSnapshot: true,
        quantity: true,
        unitSellingPrice: true,
        lineTotal: true,
        invoice: {
          select: {
            invoiceNumber: true,
            invoiceDate: true,
            status: true,
          },
        },
      },
      orderBy: [
        { invoice: { invoiceDate: 'asc' } },
        { invoice: { id: 'asc' } },
        { id: 'asc' },
      ],
      take: OTHER_INVOICE_BULK_PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    for (const line of page) {
      yield {
        invoiceNumber: line.invoice.invoiceNumber,
        invoiceDate: line.invoice.invoiceDate,
        status: line.invoice.status,
        skuSnapshot: line.skuSnapshot,
        nameEnSnapshot: line.nameEnSnapshot,
        nameSiSnapshot: line.nameSiSnapshot,
        quantity: line.quantity,
        unitSellingPrice: line.unitSellingPrice,
        lineTotal: line.lineTotal,
      };
    }
    if (page.length < OTHER_INVOICE_BULK_PAGE_SIZE) return;
    cursor = page[page.length - 1].id;
  }
}

const VoidOtherInvoiceSchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function settingText(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = record[key];

  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  return trimmed || null;
}

function isRetryableTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const err = error as {
    code?: string;
    meta?: { code?: string; message?: string };
    message?: string;
  };

  return (
    err.code === 'P2034' ||
    err.meta?.code === '40001' ||
    err.meta?.code === '40P01' ||
    err.message?.includes('could not serialize access') === true ||
    err.message?.includes('deadlock detected') === true
  );
}

async function createInvoiceTransaction(
  input: CreateOtherInvoiceInput,
  userId: string,
) {
  return withMaintenanceProtectedTransaction(
    async (tx) => {
      // Read both settings in the same transaction snapshot.
      const [businessSetting, invoiceSetting] = await Promise.all([
        tx.appSetting.findUnique({ where: { key: 'business_info' } }),
        tx.appSetting.findUnique({ where: { key: 'other_invoice_settings' } }),
      ]);

      const business = asRecord(businessSetting?.value);
      const invoiceConfig = asRecord(invoiceSetting?.value);

      const businessName =
        settingText(business, 'name') || 'Kumari Enterprise';

      const salesPersonName =
        settingText(invoiceConfig, 'salesPersonName');

      const prefix =
        settingText(invoiceConfig, 'prefix') || 'KE';

      if (!salesPersonName) {
        throw new InvoiceError(
          'Configure the salesperson name in Settings before creating Others invoices',
          422,
        );
      }

      if (!/^[A-Z0-9]{2,10}$/.test(prefix)) {
        throw new InvoiceError(
          'The configured invoice prefix is invalid',
          422,
        );
      }

      // Merge duplicate item IDs before querying inventory.
      const quantities = new Map<string, number>();

      for (const line of input.items) {
        const total = (quantities.get(line.itemId) || 0) + line.quantity;

        if (!Number.isSafeInteger(total) || total > 1000000) {
          throw new InvoiceError(
            'Combined item quantity is too large',
            400,
          );
        }

        quantities.set(line.itemId, total);
      }

      const itemIds = [...quantities.keys()].sort();

      // Lock active item rows so an item cannot be deactivated
      // while this invoice is being created.
      const activeItems = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM public.items
        WHERE id IN (${Prisma.join(itemIds.map((itemId) => Prisma.sql`${itemId}::uuid`))})
          AND is_active = TRUE
        ORDER BY id
        FOR SHARE
      `;

      if (activeItems.length !== itemIds.length) {
        throw new InvoiceError(
          'One or more selected items are inactive or unavailable',
          409,
        );
      }

      // Lock existing inventory rows in stable order.
      const inventoryRows = await tx.$queryRaw<
        Array<{
          item_id: string;
          quantity: number;
          low_stock_threshold: number;
        }>
      >`
        SELECT item_id, quantity, low_stock_threshold
        FROM public.inventory
        WHERE item_id IN (${Prisma.join(itemIds.map((itemId) => Prisma.sql`${itemId}::uuid`))})
        ORDER BY item_id
        FOR UPDATE
      `;

      if (inventoryRows.length !== itemIds.length) {
        throw new InvoiceError(
          'Inventory records are missing for one or more selected items',
          409,
        );
      }

      const inventoryById = new Map(
        inventoryRows.map((row) => [row.item_id, row]),
      );

      const items = await tx.item.findMany({
        where: {
          id: { in: itemIds },
          isActive: true,
        },
        select: {
          id: true,
          sku: true,
          nameEn: true,
          nameSi: true,
          costPrice: true,
          sellingPrice: true,
          marketPrice: true,
        },
      });

      if (items.length !== itemIds.length) {
        throw new InvoiceError(
          'One or more selected items are unavailable',
          409,
        );
      }

      const itemById = new Map(items.map((item) => [item.id, item]));

      // Validate all requested quantities before writing anything.
      for (const itemId of itemIds) {
        const requested = quantities.get(itemId)!;
        const inventory = inventoryById.get(itemId)!;

        if (inventory.quantity < requested) {
          const item = itemById.get(itemId)!;

          throw new InvoiceError(
            `Insufficient stock for ${item.sku}. Available: ${inventory.quantity}, requested: ${requested}`,
            409,
          );
        }
      }

      // Calculate all money using Decimal, not floating-point arithmetic.
      const maximumAmount = new Prisma.Decimal('9999999999.99');

      const lines = itemIds.map((itemId) => {
        const item = itemById.get(itemId)!;
        const quantity = quantities.get(itemId)!;

        const unitPrice = new Prisma.Decimal(item.sellingPrice);
        const unitCost = new Prisma.Decimal(item.costPrice);

        const lineTotal = unitPrice
          .mul(quantity)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        if (lineTotal.gt(maximumAmount)) {
          throw new InvoiceError(
            `Invoice line amount exceeds the supported limit for ${item.sku}`,
            400,
          );
        }

        return {
          itemId,
          skuSnapshot: item.sku,
          nameEnSnapshot: item.nameEn.trim() || 'Unnamed item',
          nameSiSnapshot:
            item.nameSi.trim() || item.nameEn.trim() || 'Unnamed item',
          quantity,
          unitCostSnapshot: unitCost,
          marketPriceSnapshot: item.marketPrice,
          unitSellingPrice: unitPrice,
          lineTotal,
        };
      });

      const subtotal = lines.reduce(
        (total, line) => total.plus(line.lineTotal),
        new Prisma.Decimal(0),
      ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      const discountPercent = new Prisma.Decimal(
        String(input.discountPercent),
      );

      const discountAmount = subtotal
        .mul(discountPercent)
        .div(100)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      const packingCharge = new Prisma.Decimal(
        String(input.packingCharge),
      ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      const grandTotal = subtotal
        .minus(discountAmount)
        .plus(packingCharge)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      // Protect invoice-level NUMERIC(12,2) columns from overflow.
      if (
        subtotal.gt(maximumAmount) ||
        discountAmount.gt(maximumAmount) ||
        packingCharge.gt(maximumAmount) ||
        grandTotal.gt(maximumAmount)
      ) {
        throw new InvoiceError(
          'Invoice amount exceeds the supported limit',
          400,
        );
      }

      // Allocate the next invoice number atomically.
      const counterRows = await tx.$queryRaw<
        Array<{ last_number: bigint }>
      >`
        INSERT INTO public.other_invoice_counters (
          prefix,
          last_number,
          updated_at
        )
        VALUES (${prefix}, 1, NOW())
        ON CONFLICT (prefix)
        DO UPDATE SET
          last_number = public.other_invoice_counters.last_number + 1,
          updated_at = NOW()
        RETURNING last_number
      `;

      if (counterRows.length !== 1) {
        throw new Error('Failed to allocate invoice number');
      }

      const sequence = counterRows[0].last_number
        .toString()
        .padStart(4, '0');

      const invoiceNumber = `INV-${prefix}-${sequence}`;

      // Date-only value: UTC midnight avoids timezone date shifting.
      const invoiceDate = new Date(
        `${input.invoiceDate}T00:00:00.000Z`,
      );
      const bankSnapshot = invoiceBankDetailsSnapshot(invoiceConfig, input.includeBankDetails);
      if (input.includeBankDetails && !hasRequiredBankDetails(bankSnapshot)) {
        throw new InvoiceError(
          'Bank details are not fully configured. Ask an administrator to configure them or disable bank details.',
          422,
        );
      }

      const invoice = await tx.otherInvoice.create({
        data: {
          invoiceNumber,
          customerName: input.customerName,
          outletAddress: input.outletAddress,
          customerPhone: input.customerPhone,
          invoiceDate,
          subtotal,
          discountPercent,
          discountAmount,
          packingCharge,
          grandTotal,

          businessName,
          businessAddress: settingText(business, 'address'),
          businessSalesPersonName: salesPersonName,
          businessEmail: settingText(invoiceConfig, 'businessEmail'),
          businessBankName: bankSnapshot.bankName,
          businessBankAccountHolderName: bankSnapshot.accountHolderName,
          businessBankAccountNumber: bankSnapshot.accountNumber,
          businessBankBranch: bankSnapshot.branch,
          businessPhone: settingText(invoiceConfig, 'businessPhone'),

          createdBy: userId,

          items: {
            create: lines,
          },
        },
        select: {
          ...OtherInvoiceResponseFields,
          items: true,
        },
      });

      // Deduct stock and record movements.
      for (const line of lines) {
        const deduction = await tx.inventory.updateMany({
          where: {
            itemId: line.itemId,
            quantity: { gte: line.quantity },
          },
          data: {
            quantity: { decrement: line.quantity },
          },
        });

        if (deduction.count !== 1) {
          throw new InvoiceError(
            `Stock changed while creating invoice for ${line.skuSnapshot}. Please retry.`,
            409,
          );
        }

        await tx.stockMovement.create({
          data: {
            itemId: line.itemId,
            quantityDelta: -line.quantity,
            reason: 'sale',
            referenceId: invoice.id,
            createdBy: userId,
            note: `Others invoice ${invoiceNumber}`,
          },
        });

        const previousInventory = inventoryById.get(line.itemId)!;
        await syncStockAlert(tx, {
          itemId: line.itemId,
          quantity: previousInventory.quantity - line.quantity,
          lowStockThreshold: previousInventory.low_stock_threshold,
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'other_invoice.created',
          entityType: 'other_invoice',
          entityId: invoice.id,
          details: {
            invoiceNumber,
            itemCount: lines.length,
            subtotal: subtotal.toFixed(2),
            discountPercent: discountPercent.toString(),
            discountAmount: discountAmount.toFixed(2),
            packingCharge: packingCharge.toFixed(2),
            grandTotal: grandTotal.toFixed(2),
          },
        },
      });

      return invoice;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

async function updateInvoiceTransaction(
  id: string,
  input: z.infer<typeof UpdateOtherInvoiceSchema>,
  userId: string,
) {
  return withMaintenanceProtectedTransaction(
    async (tx) => {
      const lockedInvoices = await tx.$queryRaw<
        Array<{ id: string; status: string }>
      >`
        SELECT id, status
        FROM public.other_invoices
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      const lockedInvoice = lockedInvoices[0];

      if (!lockedInvoice) {
        throw new InvoiceError('Others invoice not found', 404);
      }
      if (lockedInvoice.status !== 'completed') {
        throw new InvoiceError('Only completed invoices can be edited', 409);
      }

      const previous = await tx.otherInvoice.findUnique({
        where: { id },
        select: {
          ...OtherInvoiceResponseFields,
          items: true,
        },
      });

      if (!previous) {
        throw new InvoiceError('Others invoice not found', 404);
      }
      if (getOtherInvoiceRevision(previous) !== input.expectedRevision) {
        throw new InvoiceError(
          'This invoice was changed by another user. Reload it before saving.',
          409,
        );
      }

      const previousByItemId = new Map(
        previous.items.map((line) => [line.itemId, line]),
      );
      const nextQuantities = mergeInvoiceQuantities(input.items);
      const itemIds = [...new Set([
        ...previous.items.map((line) => line.itemId),
        ...nextQuantities.keys(),
      ])].sort();
      const requestedIds = [...nextQuantities.keys()].sort();

      const lockedItems = await tx.$queryRaw<
        Array<{ id: string; is_active: boolean }>
      >`
        SELECT id, is_active
        FROM public.items
        WHERE id IN (${Prisma.join(itemIds.map((itemId) => Prisma.sql`${itemId}::uuid`))})
        ORDER BY id
        FOR SHARE
      `;
      const lockedItemById = new Map(lockedItems.map((item) => [item.id, item]));

      if (itemIds.some((itemId) => !lockedItemById.has(itemId))) {
        throw new InvoiceError(
          'An invoice item is no longer available. No changes were committed.',
          409,
        );
      }
      for (const itemId of requestedIds) {
        if (!lockedItemById.get(itemId)?.is_active && !previousByItemId.has(itemId)) {
          throw new InvoiceError(
            'One or more selected items are inactive or unavailable',
            409,
          );
        }
      }

      const lockedInventory = await tx.$queryRaw<
        Array<{ item_id: string; quantity: number; low_stock_threshold: number }>
      >`
        SELECT item_id, quantity, low_stock_threshold
        FROM public.inventory
        WHERE item_id IN (${Prisma.join(itemIds.map((itemId) => Prisma.sql`${itemId}::uuid`))})
        ORDER BY item_id
        FOR UPDATE
      `;
      if (lockedInventory.length !== itemIds.length) {
        throw new InvoiceError(
          'Inventory records are missing for one or more invoice items. No changes were committed.',
          409,
        );
      }

      const inventoryById = new Map(
        lockedInventory.map((row) => [row.item_id, row]),
      );
      const catalogueItems = await tx.item.findMany({
        where: { id: { in: itemIds } },
        select: {
          id: true,
          sku: true,
          nameEn: true,
          nameSi: true,
          costPrice: true,
          sellingPrice: true,
          marketPrice: true,
        },
      });
      const catalogueById = new Map(catalogueItems.map((item) => [item.id, item]));
      const maximumAmount = new Prisma.Decimal('9999999999.99');

      const lines = [...nextQuantities.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([itemId, quantity]) => {
          const currentItem = catalogueById.get(itemId);
          if (!currentItem) {
            throw new InvoiceError('One or more selected items are unavailable', 409);
          }

          const previousLine = previousByItemId.get(itemId);
          const unitPrice = new Prisma.Decimal(
            previousLine?.unitSellingPrice ?? currentItem.sellingPrice,
          );
          const unitCost = new Prisma.Decimal(
            previousLine?.unitCostSnapshot ?? currentItem.costPrice,
          );
          const lineTotal = unitPrice
            .mul(quantity)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          if (lineTotal.gt(maximumAmount)) {
            throw new InvoiceError(
              `Invoice line amount exceeds the supported limit for ${currentItem.sku}`,
              400,
            );
          }

          return {
            itemId,
            skuSnapshot: previousLine?.skuSnapshot ?? currentItem.sku,
            nameEnSnapshot: previousLine?.nameEnSnapshot ?? (currentItem.nameEn.trim() || 'Unnamed item'),
            nameSiSnapshot: previousLine?.nameSiSnapshot ?? (
              currentItem.nameSi.trim() || currentItem.nameEn.trim() || 'Unnamed item'
            ),
            quantity,
            unitCostSnapshot: unitCost,
            marketPriceSnapshot: previousLine
              ? previousLine.marketPriceSnapshot
              : currentItem.marketPrice,
            unitSellingPrice: unitPrice,
            lineTotal,
          };
        });

      const subtotal = lines.reduce(
        (sum, line) => sum.plus(line.lineTotal),
        new Prisma.Decimal(0),
      ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const discountPercent = new Prisma.Decimal(String(input.discountPercent));
      const discountAmount = subtotal
        .mul(discountPercent)
        .div(100)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const packingCharge = new Prisma.Decimal(String(input.packingCharge))
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const grandTotal = subtotal
        .minus(discountAmount)
        .plus(packingCharge)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      if (
        subtotal.gt(maximumAmount) ||
        discountAmount.gt(maximumAmount) ||
        packingCharge.gt(maximumAmount) ||
        grandTotal.gt(maximumAmount)
      ) {
        throw new InvoiceError('Invoice amount exceeds the supported limit', 400);
      }

      const adjustments = getOtherInvoiceStockAdjustments(previous.items, lines);
      for (const adjustment of adjustments) {
        const inventory = inventoryById.get(adjustment.itemId)!;
        const updated = adjustment.quantityDelta > 0
          ? await tx.inventory.updateMany({
              where: { itemId: adjustment.itemId },
              data: { quantity: { increment: adjustment.quantityDelta } },
            })
          : await tx.inventory.updateMany({
              where: {
                itemId: adjustment.itemId,
                quantity: { gte: -adjustment.quantityDelta },
              },
              data: { quantity: { decrement: -adjustment.quantityDelta } },
            });

        if (updated.count !== 1) {
          const item = catalogueById.get(adjustment.itemId);
          throw new InvoiceError(
            `Insufficient stock for ${item?.sku ?? 'an invoice item'}. No changes were committed.`,
            409,
          );
        }

        await tx.stockMovement.create({
          data: {
            itemId: adjustment.itemId,
            quantityDelta: adjustment.quantityDelta,
            reason: 'other_invoice_edit',
            referenceId: id,
            createdBy: userId,
            note: `Others invoice ${previous.invoiceNumber} edited`,
          },
        });

        await syncStockAlert(tx, {
          itemId: adjustment.itemId,
          quantity: inventory.quantity + adjustment.quantityDelta,
          lowStockThreshold: inventory.low_stock_threshold,
        });
      }

      const before = {
        customerName: previous.customerName,
        outletAddress: previous.outletAddress,
        customerPhone: previous.customerPhone,
        invoiceDate: previous.invoiceDate.toISOString().slice(0, 10),
        subtotal: previous.subtotal.toString(),
        discountPercent: previous.discountPercent.toString(),
        discountAmount: previous.discountAmount.toString(),
        packingCharge: previous.packingCharge.toString(),
        grandTotal: previous.grandTotal.toString(),
        items: previous.items.map((line) => ({
          itemId: line.itemId,
          sku: line.skuSnapshot,
          quantity: line.quantity,
          unitSellingPrice: line.unitSellingPrice.toString(),
          lineTotal: line.lineTotal.toString(),
        })),
      };

      await tx.otherInvoiceItem.deleteMany({ where: { invoiceId: id } });
      await tx.otherInvoiceItem.createMany({
        data: lines.map((line) => ({ ...line, invoiceId: id })),
      });

      const updatedInvoice = await tx.otherInvoice.update({
        where: { id },
        data: {
          customerName: input.customerName,
          outletAddress: input.outletAddress,
          customerPhone: input.customerPhone,
          invoiceDate: new Date(`${input.invoiceDate}T00:00:00.000Z`),
          subtotal,
          discountPercent,
          discountAmount,
          packingCharge,
          grandTotal,
        },
        select: {
          ...OtherInvoiceResponseFields,
          items: true,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'other_invoice.edited',
          entityType: 'other_invoice',
          entityId: id,
          details: {
            invoiceNumber: previous.invoiceNumber,
            before,
            after: {
              customerName: updatedInvoice.customerName,
              outletAddress: updatedInvoice.outletAddress,
              customerPhone: updatedInvoice.customerPhone,
              invoiceDate: input.invoiceDate,
              subtotal: subtotal.toFixed(2),
              discountPercent: discountPercent.toFixed(2),
              discountAmount: discountAmount.toFixed(2),
              packingCharge: packingCharge.toFixed(2),
              grandTotal: grandTotal.toFixed(2),
              items: lines.map((line) => ({
                itemId: line.itemId,
                sku: line.skuSnapshot,
                quantity: line.quantity,
                unitSellingPrice: line.unitSellingPrice.toFixed(2),
                lineTotal: line.lineTotal.toFixed(2),
              })),
            },
            stockAdjustments: adjustments.map(({ itemId, quantityDelta }) => ({
              itemId,
              quantityDelta,
            })),
          },
        },
      });

      return updatedInvoice;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

// GET /api/other-invoices/config
// Exposes only the business identity needed for invoice creation previews.
router.get(
  '/config',
  authorize('other-invoices:create'),
  asyncHandler(async (_req, res) => {
    const [businessSetting, invoiceSetting] = await Promise.all([
      prisma.appSetting.findUnique({ where: { key: 'business_info' } }),
      prisma.appSetting.findUnique({ where: { key: 'other_invoice_settings' } }),
    ]);

    const business = asRecord(businessSetting?.value);
    const invoiceConfig = asRecord(invoiceSetting?.value);

    res.json({
      businessName: settingText(business, 'name') || 'Kumari Enterprise',
      businessAddress: settingText(business, 'address'),
      salesPersonName: settingText(invoiceConfig, 'salesPersonName'),
      businessEmail: settingText(invoiceConfig, 'businessEmail'),
      businessPhone: settingText(invoiceConfig, 'businessPhone'),
      bankName: settingText(invoiceConfig, 'bankName'),
      bankAccountHolderName: settingText(invoiceConfig, 'bankAccountHolderName'),
      bankAccountNumber: settingText(invoiceConfig, 'bankAccountNumber'),
      bankBranch: settingText(invoiceConfig, 'bankBranch'),
    });
  }),
);

// GET /api/other-invoices/items
// Returns active items regardless of student billing eligibility.
const OtherInvoiceItemQuerySchema = z.object({ q: OptionalSearchTextSchema }).passthrough();

router.get(
  '/items',
  authorize('other-invoices:create'),
  validate(OtherInvoiceItemQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    try {
      const q = typeof req.query.q === 'string'
        ? req.query.q.trim()
        : '';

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
          id: true,
          sku: true,
          nameEn: true,
          nameSi: true,
          sellingPrice: true,
          marketPrice: true,
          inventory: {
            select: {
              quantity: true,
              lowStockThreshold: true,
            },
          },
        },
      });

      res.json(
        sortHandOverItemsBySku(items).map((item) => ({
          id: item.id,
          sku: item.sku,
          nameEn: item.nameEn,
          nameSi: item.nameSi,
          sellingPrice: item.sellingPrice,
          marketPrice: item.marketPrice,
          stockQuantity: item.inventory?.quantity ?? null,
          lowStockThreshold: item.inventory?.lowStockThreshold ?? null,
        })),
      );
    } catch (error) {
      logRequestError('Failed to load Others Billing items:', error);
      res.status(500).json({
        message: 'Failed to load items for Others Billing',
      });
    }
  }),
);

router.get(
  '/bulk-excel',
  authorize('other-invoices:view'),
  validate(OtherInvoiceBulkExcelQuerySchema, 'query'),
  reportExportConcurrencyLimit,
  asyncHandler(async (req, res) => {
    const input = req.query as unknown as z.infer<typeof OtherInvoiceBulkExcelQuerySchema>;
    const where = buildOtherInvoiceBulkWhere(input);
    const directory = await mkdtemp(join(tmpdir(), 'bookshop-other-invoices-'));
    const file = join(directory, 'other-invoices.xlsx');
    let output: WriteStream | undefined;
    let outputError: Error | undefined;

    try {
      await prisma.$transaction(async (tx) => {
        const [invoiceCount, lineCount] = await Promise.all([
          tx.otherInvoice.count({ where }),
          tx.otherInvoiceItem.count({ where: { invoice: { is: where } } }),
        ]);
        assertOtherInvoiceBulkResultWithinLimits(invoiceCount, lineCount);

        output = createWriteStream(file, { flags: 'wx', mode: 0o600 });
        output.on('error', (error) => { outputError = error; });
        await writeOtherInvoiceBulkWorkbook(output, {
          from: input.from,
          to: input.to,
          statusFilter: input.status === 'all' ? 'All statuses' : input.status,
          includeVoided: input.includeVoided,
          generatedAt: new Date(),
          invoices: iterateBulkInvoiceSummaries(tx, where),
          lines: iterateBulkInvoiceLines(tx, where),
        });
        if (outputError) throw outputError;
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 10_000,
        timeout: 120_000,
      });

      if (output) await finished(output);
      const filename = safeOtherInvoiceBulkFilename(input);
      const headers = otherInvoiceBulkDownloadHeaders(filename);
      res.setHeader('Cache-Control', headers.cacheControl);
      res.setHeader('Content-Type', headers.contentType);
      res.setHeader('Content-Disposition', headers.contentDisposition);
      await new Promise<void>((resolve, reject) => {
        res.download(file, filename, (error) => error ? reject(error) : resolve());
      });
    } finally {
      if (output && !output.closed) {
        output.destroy();
        await finished(output).catch(() => undefined);
      }
      await rm(directory, { recursive: true, force: true });
    }
  }),
);

// GET /api/other-invoices
// Paginated invoice history, independent of student/company billing.
router.get(
  '/',
  authorize('other-invoices:view'),
  validate(OtherInvoiceSearchSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { q, status, from, to, limit, offset } =
      OtherInvoiceSearchSchema.parse(req.query);

    const where: Prisma.OtherInvoiceWhereInput = {};

    if (status !== 'all') {
      where.status = status;
    }

    if (from || to) {
      where.invoiceDate = {
        ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
        ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}),
      };
    }

    if (q) {
      where.OR = [
        { invoiceNumber: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.otherInvoice.findMany({
        where,
        select: {
          id: true,
          invoiceNumber: true,
          customerName: true,
          customerPhone: true,
          invoiceDate: true,
          subtotal: true,
          discountPercent: true,
          discountAmount: true,
          packingCharge: true,
          grandTotal: true,
          status: true,
          createdAt: true,
        },
        orderBy: [
          { invoiceDate: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: limit,
        skip: offset,
      }),
      prisma.otherInvoice.count({ where }),
    ]);

    res.json({ items, total, limit, offset });
  }),
);

// GET /api/other-invoices/:id
// Historical invoice data comes exclusively from stored snapshots.
router.get(
  '/:id',
  authorize('other-invoices:view'),
  validate(OtherInvoiceIdSchema, 'params'),
  asyncHandler(async (req, res) => {
    const invoice = await prisma.otherInvoice.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        invoiceNumber: true,
        customerName: true,
        outletAddress: true,
        customerPhone: true,
        invoiceDate: true,
        subtotal: true,
        discountPercent: true,
        discountAmount: true,
        packingCharge: true,
        grandTotal: true,
        status: true,
        businessName: true,
        businessAddress: true,
        businessSalesPersonName: true,
        businessEmail: true,
        businessBankName: true,
        businessBankAccountHolderName: true,
        businessBankAccountNumber: true,
        businessBankBranch: true,
        businessPhone: true,
        createdAt: true,
        voidedAt: true,
        voidReason: true,
        creator: {
          select: { displayName: true },
        },
        voider: {
          select: { displayName: true },
        },
        items: {
          select: {
            id: true,
            itemId: true,
            skuSnapshot: true,
            nameEnSnapshot: true,
            nameSiSnapshot: true,
            quantity: true,
            unitSellingPrice: true,
            lineTotal: true,
          },
          orderBy: { skuSnapshot: 'asc' },
        },
      },
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Others invoice not found' });
    }

    return res.json(invoice);
  }),
);

router.get(
  '/:id/edit',
  authorize('other-invoices:create'),
  validate(OtherInvoiceIdSchema, 'params'),
  asyncHandler(async (req, res) => {
    const invoice = await prisma.otherInvoice.findUnique({
      where: { id: req.params.id },
      select: {
        ...OtherInvoiceResponseFields,
        items: {
          orderBy: { skuSnapshot: 'asc' },
          select: {
            id: true,
            invoiceId: true,
            itemId: true,
            skuSnapshot: true,
            nameEnSnapshot: true,
            nameSiSnapshot: true,
            quantity: true,
            marketPriceSnapshot: true,
            unitCostSnapshot: true,
            unitSellingPrice: true,
            lineTotal: true,
            item: {
              select: {
                isActive: true,
                inventory: { select: { quantity: true } },
              },
            },
          },
        },
      },
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Others invoice not found' });
    }
    if (invoice.status !== 'completed') {
      return res.status(409).json({ error: 'Only completed invoices can be edited' });
    }

    const { items, ...invoiceData } = invoice;
    return res.json({
      ...invoiceData,
      revision: getOtherInvoiceRevision(invoice),
      items: items.map(({ item, ...line }) => ({
        ...(({ unitCostSnapshot: _internalCost, ...publicLine }) => publicLine)(line),
        stockQuantity: item.inventory?.quantity ?? null,
        itemActive: item.isActive,
      })),
    });
  }),
);

router.get(
  '/:id/pdf',
  authorize('other-invoices:view'),
  validate(OtherInvoiceIdSchema, 'params'),
  validate(OtherInvoicePdfExportQuerySchema, 'query'),
  asyncHandler(async (req, res, next) => {
    try {
      const { marketPrice } = req.query as z.infer<typeof OtherInvoicePdfExportQuerySchema>;
      const { buildOtherInvoicePdf } = await import('./pdf.js');
      const result = await buildOtherInvoicePdf(
        req.params.id,
        marketPrice === 'true',
      );

      if (!result) {
        return res.status(404).json({ error: 'Others invoice not found' });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('Content-Length', String(result.buffer.length));
      return res.send(result.buffer);
    } catch (error) {
      return next(error);
    }
  }),
);

router.get(
  '/:id/excel',
  authorize('other-invoices:view'),
  validate(OtherInvoiceIdSchema, 'params'),
  validate(OtherInvoiceExcelExportQuerySchema, 'query'),
  asyncHandler(async (req, res, next) => {
    try {
      const { marketPrice } = req.query as z.infer<typeof OtherInvoiceExcelExportQuerySchema>;
      const { buildOtherInvoiceExcel } = await import('./excel.js');
      const result = await buildOtherInvoiceExcel(
        req.params.id,
        marketPrice === 'true',
      );

      if (!result) {
        return res.status(404).json({ error: 'Others invoice not found' });
      }

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('Content-Length', String(result.buffer.length));
      return res.send(result.buffer);
    } catch (error) {
      return next(error);
    }
  }),
);

// POST /api/other-invoices
router.post(
  '/',
  authorize('other-invoices:create'),
  validate(CreateOtherInvoiceSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const input = req.body as CreateOtherInvoiceInput;
    const userId = req.user!.id;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const invoice = await createInvoiceTransaction(input, userId);

        return res.status(201).json(invoice);
      } catch (error) {
        if (error instanceof MaintenanceActiveError) return next(error);
        if (error instanceof InvoiceError) {
          return res.status(error.status).json({
            error: error.message,
          });
        }

        if (isRetryableTransactionError(error)) {
          continue;
        }

        logRequestError('Failed to create Others invoice:', error);

        return res.status(500).json({
          error: 'Failed to create invoice. No invoice or stock changes were committed.',
        });
      }
    }

    return res.status(503).json({
      error: 'Invoice creation could not complete because of concurrent database activity. Please retry.',
    });
  }),
);

router.patch(
  '/:id',
  authorize('other-invoices:create'),
  validate(OtherInvoiceIdSchema, 'params'),
  validate(UpdateOtherInvoiceSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const input = req.body as z.infer<typeof UpdateOtherInvoiceSchema>;
    const userId = req.user!.id;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const invoice = await updateInvoiceTransaction(req.params.id, input, userId);
        return res.json(invoice);
      } catch (error) {
        if (error instanceof MaintenanceActiveError) return next(error);
        if (error instanceof InvoiceError) {
          return res.status(error.status).json({ error: error.message });
        }

        if (isRetryableTransactionError(error)) {
          continue;
        }

        logRequestError('Failed to update Others invoice:', error);
        return res.status(500).json({
          error: 'Failed to update invoice. No invoice or stock changes were committed.',
        });
      }
    }

    return res.status(503).json({
      error: 'Invoice editing could not complete because of concurrent database activity. Please retry.',
    });
  }),
);

// POST /api/other-invoices/:id/void
// Restore stock and void the invoice atomically.
router.post(
  '/:id/void',
  authorize('other-invoices:void'),
  validate(OtherInvoiceIdSchema, 'params'),
  validate(VoidOtherInvoiceSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { id } = req.params;
    const { reason } = req.body as z.infer<typeof VoidOtherInvoiceSchema>;
    const userId = req.user!.id;

    try {
      await withMaintenanceProtectedTransaction(async (tx) => {
        // Serialize concurrent void requests for this invoice.
        const lockedInvoices = await tx.$queryRaw<
          Array<{ id: string; status: string; invoiceNumber: string }>
        >`
          SELECT id, status, invoice_number AS "invoiceNumber"
          FROM public.other_invoices
          WHERE id = ${id}::uuid
          FOR UPDATE
        `;

        const invoice = lockedInvoices[0];

        if (!invoice) {
          throw new InvoiceError('Others invoice not found', 404);
        }

        if (invoice.status === 'void') {
          throw new InvoiceError('This invoice has already been voided', 409);
        }

        if (invoice.status !== 'completed') {
          throw new InvoiceError('Only completed invoices can be voided', 409);
        }

        const lines = await tx.otherInvoiceItem.findMany({
          where: { invoiceId: id },
          select: {
            itemId: true,
            quantity: true,
          },
          orderBy: { itemId: 'asc' },
        });

        if (lines.length === 0) {
          throw new InvoiceError('Invoice has no items to restore', 409);
        }

        const itemIds = lines.map((line) => line.itemId);

        // Lock inventory rows in stable order to avoid lock-order conflicts.
        const lockedInventory = await tx.$queryRaw<
          Array<{ itemId: string }>
        >`
          SELECT item_id AS "itemId"
          FROM public.inventory
          WHERE item_id IN (${Prisma.join(itemIds.map((itemId) => Prisma.sql`${itemId}::uuid`))})
          ORDER BY item_id
          FOR UPDATE
        `;

        const existingInventory = new Set(
          lockedInventory.map((row) => row.itemId),
        );

        const missingInventory = itemIds.filter(
          (itemId) => !existingInventory.has(itemId),
        );

        if (missingInventory.length > 0) {
          throw new InvoiceError(
            'Stock restoration failed because inventory records are missing. No changes were committed.',
            409,
          );
        }

        for (const line of lines) {
          const restored = await tx.inventory.updateMany({
            where: { itemId: line.itemId },
            data: {
              quantity: { increment: line.quantity },
            },
          });

          if (restored.count !== 1) {
            throw new InvoiceError(
              'Stock restoration failed. No changes were committed.',
              409,
            );
          }

          const inventory = await tx.inventory.findUniqueOrThrow({
            where: { itemId: line.itemId },
          });
          await syncStockAlert(tx, inventory);

          await tx.stockMovement.create({
            data: {
              itemId: line.itemId,
              quantityDelta: line.quantity,
              reason: 'void_reversal',
              referenceId: id,
              createdBy: userId,
              note: `Others invoice void: ${reason}`,
            },
          });
        }

        await tx.otherInvoice.update({
          where: { id },
          data: {
            status: 'void',
            voidedAt: new Date(),
            voidedBy: userId,
            voidReason: reason,
          },
        });

        await tx.auditLog.create({
          data: {
            userId,
            action: 'other_invoice.voided',
            entityType: 'other_invoice',
            entityId: id,
            details: {
              reason,
              invoiceNumber: invoice.invoiceNumber,
              restoredLineCount: lines.length,
              restoredQuantity: lines.reduce(
                (total, line) => total + line.quantity,
                0,
              ),
            },
          },
        });
      });

      return res.json({ ok: true });
    } catch (error) {
      if (error instanceof MaintenanceActiveError) return next(error);
      if (error instanceof InvoiceError) {
        return res.status(error.status).json({ error: error.message });
      }

      logRequestError('Failed to void Others invoice:', error);

      return res.status(500).json({
        error: 'Failed to void invoice. No invoice or stock changes were committed.',
      });
    }
  }),
);

export default router;
