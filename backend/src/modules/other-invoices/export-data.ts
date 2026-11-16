import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { getBusinessLogoForDocument } from '../settings/logo-routes.js';
import {
  resolveBankDetails,
  type OtherInvoiceDocumentData,
} from './document-data.js';

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export async function getOtherInvoiceDocumentData(
  invoiceId: string,
): Promise<OtherInvoiceDocumentData | null> {
  const [invoice, settings, logo] = await Promise.all([
    prisma.otherInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        items: {
          orderBy: [{ skuSnapshot: 'asc' }, { id: 'asc' }],
          select: {
            skuSnapshot: true,
            nameEnSnapshot: true,
            quantity: true,
            unitSellingPrice: true,
            lineTotal: true,
            marketPriceSnapshot: true,
          },
        },
      },
    }),
    prisma.appSetting.findUnique({
      where: { key: 'other_invoice_settings' },
    }),
    getBusinessLogoForDocument(),
  ]);

  if (!invoice) return null;

  const invoiceSettings = asRecord(settings?.value);
  const documentInvoice: OtherInvoiceDocumentData['invoice'] = {
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    customerName: invoice.customerName,
    outletAddress: invoice.outletAddress,
    customerPhone: invoice.customerPhone,
    subtotal: invoice.subtotal,
    discountPercent: invoice.discountPercent,
    discountAmount: invoice.discountAmount,
    packingCharge: invoice.packingCharge,
    grandTotal: invoice.grandTotal,
    businessName: invoice.businessName,
    businessAddress: invoice.businessAddress,
    businessPhone: invoice.businessPhone,
    businessEmail: invoice.businessEmail,
    businessBankAccountDetails: invoice.businessBankAccountDetails,
    businessBankBranch: invoice.businessBankBranch,
    items: invoice.items,
  };

  return {
    invoice: documentInvoice,
    bank: resolveBankDetails(invoiceSettings, documentInvoice),
    logo,
  };
}
