import { Prisma } from '@prisma/client';

export interface OtherInvoiceDocumentLine {
  skuSnapshot: string;
  nameEnSnapshot: string;
  nameSiSnapshot: string;
  quantity: number;
  unitSellingPrice: Prisma.Decimal | string;
  lineTotal: Prisma.Decimal | string;
  marketPriceSnapshot: Prisma.Decimal | string | null;
}

export interface OtherInvoiceDocumentData {
  invoice: {
    invoiceNumber: string;
    invoiceDate: Date;
    customerName: string | null;
    outletAddress: string | null;
    customerPhone: string | null;
    status: string;
    subtotal: Prisma.Decimal | string;
    discountPercent: Prisma.Decimal | string;
    discountAmount: Prisma.Decimal | string;
    packingCharge: Prisma.Decimal | string;
    grandTotal: Prisma.Decimal | string;
    businessName: string;
    businessAddress: string | null;
    businessPhone: string | null;
    businessEmail: string | null;
    items: OtherInvoiceDocumentLine[];
  };
  bank: {
    bankName: string | null;
    accountHolderName: string | null;
    accountNumber: string | null;
    branch: string | null;
  };
  logo: {
    buffer: Buffer;
    mimeType: 'image/png' | 'image/jpeg';
  } | null;
}

export function decimal(value: Prisma.Decimal | string): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

export function snapshotBankDetails(
  settings: Record<string, unknown>,
): OtherInvoiceDocumentData['bank'] {
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null;

  return {
    bankName: text(settings.bankName),
    accountHolderName: text(settings.bankAccountHolderName),
    accountNumber: text(settings.bankAccountNumber),
    branch: text(settings.bankBranch),
  };
}

export function invoiceBankDetailsSnapshot(
  settings: Record<string, unknown>,
  includeBankDetails: boolean,
): OtherInvoiceDocumentData['bank'] {
  if (!includeBankDetails) {
    return {
      bankName: null,
      accountHolderName: null,
      accountNumber: null,
      branch: null,
    };
  }
  return snapshotBankDetails(settings);
}

export function hasRequiredBankDetails(bank: OtherInvoiceDocumentData['bank']): boolean {
  return Boolean(
    bank.bankName?.trim()
      && bank.accountHolderName?.trim()
      && bank.accountNumber?.trim(),
  );
}

export function hasDiscount(data: OtherInvoiceDocumentData): boolean {
  return decimal(data.invoice.discountPercent).gt(0)
    || decimal(data.invoice.discountAmount).gt(0);
}

export function marketPriceDifference(
  data: OtherInvoiceDocumentData,
): Prisma.Decimal | null {
  if (
    data.invoice.items.length === 0 ||
    data.invoice.items.some((line) => line.marketPriceSnapshot === null)
  ) {
    return null;
  }

  return data.invoice.items.reduce(
    (total, line) => total.plus(
      decimal(line.marketPriceSnapshot!)
        .minus(line.unitSellingPrice)
        .mul(line.quantity),
    ),
    new Prisma.Decimal(0),
  ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function hasBankDetails(data: OtherInvoiceDocumentData): boolean {
  return Boolean(
    data.bank.bankName?.trim()
      || data.bank.accountHolderName?.trim()
      || data.bank.accountNumber?.trim()
      || data.bank.branch?.trim(),
  );
}

export function invoiceTableHeaders(includeMarketPrice: boolean): string[] {
  return [
    'SKU',
    'Item name (EN)',
    'Item name (SI)',
    'Quantity',
    ...(includeMarketPrice ? ['Market price (comparison)'] : []),
    'Unit selling price',
    'Line total',
  ];
}
