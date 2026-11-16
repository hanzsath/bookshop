import { Prisma } from '@prisma/client';

export interface OtherInvoiceDocumentLine {
  skuSnapshot: string;
  nameEnSnapshot: string;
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
    subtotal: Prisma.Decimal | string;
    discountPercent: Prisma.Decimal | string;
    discountAmount: Prisma.Decimal | string;
    packingCharge: Prisma.Decimal | string;
    grandTotal: Prisma.Decimal | string;
    businessName: string;
    businessAddress: string | null;
    businessPhone: string | null;
    businessEmail: string | null;
    businessBankAccountDetails: string | null;
    businessBankBranch: string | null;
    items: OtherInvoiceDocumentLine[];
  };
  bank: {
    bankName: string | null;
    accountHolderName: string | null;
    accountNumber: string | null;
    branch: string | null;
    legacyDetails: string | null;
  };
  logo: {
    buffer: Buffer;
    mimeType: 'image/png' | 'image/jpeg';
  } | null;
}

export function decimal(value: Prisma.Decimal | string): Prisma.Decimal {
  return new Prisma.Decimal(value);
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

export function resolveBankDetails(
  settings: Record<string, unknown>,
  invoice: OtherInvoiceDocumentData['invoice'],
): OtherInvoiceDocumentData['bank'] {
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() ? value : null;

  const bankName = text(settings.bankName);
  const accountHolderName = text(settings.bankAccountHolderName);
  const accountNumber = text(settings.bankAccountNumber);
  const branch = text(settings.bankBranch) ?? text(invoice.businessBankBranch);
  const hasStructuredDetails = Boolean(
    bankName || accountHolderName || accountNumber,
  );

  return {
    bankName,
    accountHolderName,
    accountNumber,
    branch,
    legacyDetails: hasStructuredDetails
      ? null
      : text(settings.bankAccountDetails)
        ?? text(invoice.businessBankAccountDetails),
  };
}

export function hasBankDetails(data: OtherInvoiceDocumentData): boolean {
  return Boolean(
    data.bank.bankName
      || data.bank.accountHolderName
      || data.bank.accountNumber
      || data.bank.branch
      || data.bank.legacyDetails,
  );
}

export function invoiceTableHeaders(includeMarketPrice: boolean): string[] {
  return [
    'Item Number',
    'Item Name EN',
    'Unit / Quantity',
    ...(includeMarketPrice ? ['Market Price'] : []),
    'Sale Price',
    'Net Amount',
  ];
}
