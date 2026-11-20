import PDFDocument from 'pdfkit';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import {
  BillBusinessInfo,
  drawStudentSalesInvoice,
} from './bill-pdf-layout.js';

export const BILL_PDF_STUDENT_SELECT = {
  studentNumber: true,
  barcode: true,
  company: { select: { name: true, code: true } },
} satisfies Prisma.StudentSelect;

async function getBusinessInfo(): Promise<BillBusinessInfo> {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'business_info' },
  });
  const value = (setting?.value as Partial<BillBusinessInfo> | null) ?? {};
  return {
    name: value.name ?? 'Kumari Enterprise',
    tagline: value.tagline ?? null,
    address: value.address ?? null,
    phone: value.phone ?? null,
    email: value.email ?? null,
  };
}

export async function buildBillPdf(
  saleId: string,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      saleNumber: true,
      status: true,
      subtotal: true,
      packingCharge: true,
      grandTotal: true,
      completedAt: true,
      createdAt: true,
      student: { select: BILL_PDF_STUDENT_SELECT },
      items: {
        select: {
          quantity: true,
          skuSnapshot: true,
          unitPrice: true,
          lineTotal: true,
          item: { select: { nameEn: true } },
        },
      },
      creator: { select: { displayName: true } },
    },
  });

  if (!sale) return null;

  const business = await getBusinessInfo();
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 35, bottom: 18, left: 42, right: 42 },
    bufferPages: true,
    info: {
      Title: `Invoice ${sale.saleNumber}`,
      Author: business.name,
      CreationDate: new Date(),
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const completed = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  drawStudentSalesInvoice(doc, {
    business,
    saleNumber: sale.saleNumber,
    status: sale.status,
    companyName: sale.student.company.name,
    companyCode: sale.student.company.code,
    issuedBy: sale.creator?.displayName ?? 'system',
    issuedAt: sale.completedAt ?? sale.createdAt,
    student: {
      studentNumber: sale.student.studentNumber,
      barcode: sale.student.barcode,
    },
    subtotal: Number(sale.subtotal),
    packingCharge: Number(sale.packingCharge),
    grandTotal: Number(sale.grandTotal),
    items: sale.items.map((line) => ({
      sku: line.skuSnapshot,
      nameEn: line.item.nameEn,
      quantity: line.quantity,
      unitPrice: Number(line.unitPrice),
      lineTotal: Number(line.lineTotal),
    })),
  });

  doc.end();
  await completed;

  const buffer = Buffer.concat(chunks);
  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-') || 'Business';
  const filename = `${safeName}_Invoice_${sale.saleNumber}.pdf`;

  return { buffer, filename };
}
