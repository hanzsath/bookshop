import { createHash } from 'node:crypto';
import { z } from 'zod';
import { packingChargeSchema } from './sale-rules.js';

const maximumMoneyValue = 9999999999.99;

const moneySchema = z.coerce
  .number()
  .finite()
  .min(0)
  .max(maximumMoneyValue)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    { message: 'Amount must have no more than 2 decimal places' },
  );

export const UpdateSaleItemSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.coerce.number().int().positive(),
  unitPrice: moneySchema,
  marketPrice: moneySchema.optional().nullable(),
}).strict();

export const UpdateSaleSchema = z.object({
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
  studentNumber: z.string().trim().min(1).max(50).optional(),
  barcode: z.union([z.string().trim().max(100), z.null()]).optional(),
  fullName: z.string().trim().max(200).optional(),
  notes: z.string().nullable().optional(),
  packingCharge: packingChargeSchema,
  items: z.array(UpdateSaleItemSchema).min(1).optional(),
}).strict();

export interface SaleEditSnapshot {
  id: string;
  companyId: string;
  studentId: string;
  status: string;
  subtotal: unknown;
  packingCharge: unknown;
  grandTotal: unknown;
  notes: string | null;
  student: {
    studentNumber: string;
    barcode: string | null;
    fullName: string;
  };
  items: Array<{
    id?: string;
    itemId: string;
    quantity: number;
    unitPrice: unknown;
    unitMarketPrice: unknown;
    unitCost: unknown;
    lineTotal: unknown;
  }>;
}

export function getSaleEditRevision(sale: SaleEditSnapshot): string {
  const snapshot = {
    id: sale.id,
    companyId: sale.companyId,
    studentId: sale.studentId,
    status: sale.status,
    subtotal: String(sale.subtotal),
    packingCharge: String(sale.packingCharge),
    grandTotal: String(sale.grandTotal),
    notes: sale.notes,
    student: sale.student,
    items: [...sale.items]
      .map((item) => ({
        itemId: item.itemId,
        quantity: item.quantity,
        unitPrice: String(item.unitPrice),
        unitMarketPrice: item.unitMarketPrice == null
          ? null
          : String(item.unitMarketPrice),
        unitCost: String(item.unitCost),
        lineTotal: String(item.lineTotal),
      }))
      .sort((left, right) => left.itemId.localeCompare(right.itemId)),
  };

  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

export class SaleEditValidationError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function assertSaleEditAllowed(
  status: string,
  currentRevision: string,
  expectedRevision: string,
): void {
  if (status === 'void') {
    throw new SaleEditValidationError('Voided sales cannot be edited', 400);
  }
  if (currentRevision !== expectedRevision) {
    throw new SaleEditValidationError(
      'Sale changed since it was loaded. Reload before saving.',
      409,
    );
  }
}

interface StudentIdentityQuery {
  student: {
    findFirst(args: {
      where: {
        companyId: string;
        id: { not: string };
        OR: Array<{ studentNumber: string } | { barcode: string }>;
      };
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
}

export async function assertStudentIdentityAvailable(
  tx: StudentIdentityQuery,
  input: {
    companyId: string;
    studentId: string;
    studentNumber: string;
    barcode: string | null;
  },
): Promise<void> {
  const duplicate = await tx.student.findFirst({
    where: {
      companyId: input.companyId,
      id: { not: input.studentId },
      OR: [
        { studentNumber: input.studentNumber },
        ...(input.barcode ? [{ barcode: input.barcode }] : []),
      ],
    },
    select: { id: true },
  });

  if (duplicate) {
    throw new SaleEditValidationError(
      'Student number or barcode already exists in this company.',
      409,
    );
  }
}

export interface SaleEditItemQuantity {
  itemId: string;
  quantity: number;
}

export interface SaleEditCatalogItem {
  id: string;
  costPrice: unknown;
  marketPrice: unknown;
}

export interface SaleEditSelectedItem {
  unitPrice: number;
  marketPrice?: number | null;
}

export interface SaleEditHistoricalItem {
  unitCost: unknown;
  unitMarketPrice: unknown;
}

export function resolveSaleEditItemSnapshot(
  catalogItem: SaleEditCatalogItem,
  selected: SaleEditSelectedItem,
  historical?: SaleEditHistoricalItem,
) {
  let unitMarketPrice: number | null;
  if (selected.marketPrice !== undefined) {
    unitMarketPrice = selected.marketPrice;
  } else if (historical) {
    unitMarketPrice = historical.unitMarketPrice == null
      ? null
      : Number(historical.unitMarketPrice);
  } else {
    unitMarketPrice = catalogItem.marketPrice == null
      ? null
      : Number(catalogItem.marketPrice);
  }

  return {
    itemId: catalogItem.id,
    unitPrice: selected.unitPrice,
    unitCost: historical
      ? Number(historical.unitCost)
      : Number(catalogItem.costPrice),
    unitMarketPrice,
  };
}

export interface SaleEditInventoryAdjustment {
  itemId: string;
  quantityDelta: number;
}

export function getSaleEditInventoryAdjustments(
  oldItems: readonly SaleEditItemQuantity[],
  newItems: readonly SaleEditItemQuantity[],
): SaleEditInventoryAdjustment[] {
  const previous = new Map<string, number>();
  const next = new Map<string, number>();

  for (const item of oldItems) {
    previous.set(item.itemId, (previous.get(item.itemId) ?? 0) + item.quantity);
  }
  for (const item of newItems) {
    next.set(item.itemId, (next.get(item.itemId) ?? 0) + item.quantity);
  }

  return [...new Set([...previous.keys(), ...next.keys()])]
    .sort()
    .flatMap((itemId) => {
      const quantityDelta =
        (next.get(itemId) ?? 0) - (previous.get(itemId) ?? 0);
      return quantityDelta === 0 ? [] : [{ itemId, quantityDelta }];
    });
}
