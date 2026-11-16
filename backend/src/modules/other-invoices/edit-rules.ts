import { createHash } from 'node:crypto';

export interface OtherInvoiceEditLine {
  itemId: string;
  quantity: number;
}

export interface OtherInvoiceStoredLine {
  itemId: string;
  quantity: number;
  skuSnapshot: string;
  nameEnSnapshot: string;
  nameSiSnapshot: string;
  unitCostSnapshot: { toString(): string } | string;
  unitSellingPrice: { toString(): string } | string;
}

export interface OtherInvoiceRevisionSource {
  invoiceNumber: string;
  customerName: string | null;
  outletAddress: string | null;
  customerPhone: string | null;
  invoiceDate: Date | string;
  subtotal: { toString(): string } | string;
  discountPercent: { toString(): string } | string;
  discountAmount: { toString(): string } | string;
  packingCharge: { toString(): string } | string;
  grandTotal: { toString(): string } | string;
  status: string;
  items: OtherInvoiceStoredLine[];
}

export interface OtherInvoiceStockAdjustment {
  itemId: string;
  quantityDelta: number;
}

export function getOtherInvoiceStockAdjustments(
  previousLines: Array<Pick<OtherInvoiceStoredLine, 'itemId' | 'quantity'>>,
  nextLines: OtherInvoiceEditLine[],
): OtherInvoiceStockAdjustment[] {
  const previous = new Map<string, number>();
  const next = new Map<string, number>();

  for (const line of previousLines) {
    previous.set(line.itemId, (previous.get(line.itemId) ?? 0) + line.quantity);
  }

  for (const line of nextLines) {
    next.set(line.itemId, (next.get(line.itemId) ?? 0) + line.quantity);
  }

  return [...new Set([...previous.keys(), ...next.keys()])]
    .sort()
    .flatMap((itemId) => {
      const quantityDelta = (previous.get(itemId) ?? 0) - (next.get(itemId) ?? 0);
      return quantityDelta === 0 ? [] : [{ itemId, quantityDelta }];
    });
}

export function getOtherInvoiceRevision(
  invoice: OtherInvoiceRevisionSource,
): string {
  const revisionData = {
    invoiceNumber: invoice.invoiceNumber,
    customerName: invoice.customerName,
    outletAddress: invoice.outletAddress,
    customerPhone: invoice.customerPhone,
    invoiceDate: invoice.invoiceDate instanceof Date
      ? invoice.invoiceDate.toISOString()
      : invoice.invoiceDate,
    subtotal: invoice.subtotal.toString(),
    discountPercent: invoice.discountPercent.toString(),
    discountAmount: invoice.discountAmount.toString(),
    packingCharge: invoice.packingCharge.toString(),
    grandTotal: invoice.grandTotal.toString(),
    status: invoice.status,
    items: [...invoice.items]
      .sort((left, right) => left.itemId.localeCompare(right.itemId))
      .map((line) => ({
        itemId: line.itemId,
        quantity: line.quantity,
        skuSnapshot: line.skuSnapshot,
        nameEnSnapshot: line.nameEnSnapshot,
        nameSiSnapshot: line.nameSiSnapshot,
        unitCostSnapshot: line.unitCostSnapshot.toString(),
        unitSellingPrice: line.unitSellingPrice.toString(),
      })),
  };

  return createHash('sha256').update(JSON.stringify(revisionData)).digest('hex');
}
