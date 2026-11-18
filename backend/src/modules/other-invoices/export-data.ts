import { prisma } from '../../config/database.js';
import { getBusinessLogoForDocument } from '../settings/logo-routes.js';
import {
  type OtherInvoiceDocumentData,
} from './document-data.js';

export async function getOtherInvoiceDocumentData(
  invoiceId: string,
): Promise<OtherInvoiceDocumentData | null> {
  const [invoice, logo] = await Promise.all([
    prisma.otherInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        items: {
          orderBy: [{ skuSnapshot: 'asc' }, { id: 'asc' }],
          select: {
            skuSnapshot: true,
            nameEnSnapshot: true,
            nameSiSnapshot: true,
            quantity: true,
            unitSellingPrice: true,
            lineTotal: true,
            marketPriceSnapshot: true,
          },
        },
      },
    }),
    getBusinessLogoForDocument(),
  ]);

  if (!invoice) return null;

  const documentInvoice: OtherInvoiceDocumentData['invoice'] = {
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    customerName: invoice.customerName,
    outletAddress: invoice.outletAddress,
    customerPhone: invoice.customerPhone,
    status: invoice.status,
    subtotal: invoice.subtotal,
    discountPercent: invoice.discountPercent,
    discountAmount: invoice.discountAmount,
    packingCharge: invoice.packingCharge,
    grandTotal: invoice.grandTotal,
    businessName: invoice.businessName,
    businessAddress: invoice.businessAddress,
    businessPhone: invoice.businessPhone,
    businessEmail: invoice.businessEmail,
    items: invoice.items,
  };

  return {
    invoice: documentInvoice,
    bank: {
      bankName: invoice.businessBankName,
      accountHolderName: invoice.businessBankAccountHolderName,
      accountNumber: invoice.businessBankAccountNumber,
      branch: invoice.businessBankBranch,
    },
    logo,
  };
}
