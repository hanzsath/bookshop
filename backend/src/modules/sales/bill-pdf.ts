import PDFDocument from 'pdfkit';
import { prisma } from '../../config/database.js';

interface BusinessInfo {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

async function getBusinessInfo(): Promise<BusinessInfo> {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'business_info' },
  });
  const value = (setting?.value as any) ?? {};
  return {
    name: value.name ?? 'Kumari Enterprise',
    tagline: value.tagline ?? null,
    address: value.address ?? null,
    phone: value.phone ?? null,
    email: value.email ?? null,
  };
}

function money(n: number): string {
  return `Rs ${n.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function buildBillPdf(
  saleId: string
): Promise<{ buffer: Buffer; filename: string } | null> {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      student: {
        select: {
          fullName: true,
          studentNumber: true,
          phone: true,
          email: true,
          address: true,
          company: { select: { name: true, code: true } },
        },
      },
      items: {
        include: {
          item: { select: { nameEn: true, nameSi: true, sku: true } },
        },
      },
      creator: { select: { displayName: true } },
    },
  });

  if (!sale) return null;

  const business = await getBusinessInfo();
  const issuedAt = sale.completedAt ?? sale.createdAt;

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 40, left: 45, right: 45 },
    info: {
      Title: `Invoice ${sale.saleNumber}`,
      Author: business.name,
      CreationDate: new Date(),
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const pageWidth = 595.28;
  const margin = 45;
  const contentWidth = pageWidth - margin * 2;

  // ============ BUSINESS HEADER ============
  let y = 40;
  doc
    .fontSize(20)
    .font('Helvetica-Bold')
    .fillColor('#0F172A')
    .text(business.name, margin, y);

  y += 26;
  if (business.tagline) {
    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor('#64748B')
      .text(business.tagline, margin, y);
    y += 13;
  }

  y += 4;
  doc.fontSize(9).font('Helvetica').fillColor('#475569');
  if (business.address) {
    doc.text(business.address, margin, y);
    y += 12;
  }
  if (business.phone) {
    doc.text(business.phone, margin, y);
    y += 12;
  }
  if (business.email) {
    doc.text(business.email, margin, y);
    y += 12;
  }

  // ============ INVOICE NUMBER (top right) ============
  const invoiceBoxW = 155;
  const invoiceBoxX = pageWidth - margin - invoiceBoxW;
  const invoiceBoxY = 40;

  doc
    .rect(invoiceBoxX, invoiceBoxY, invoiceBoxW, 44)
    .fill('#0F172A');

  doc
    .fillColor('#CBD5E1')
    .fontSize(7)
    .font('Helvetica-Bold')
    .text('INVOICE', invoiceBoxX, invoiceBoxY + 8, {
      width: invoiceBoxW,
      align: 'center',
      characterSpacing: 1.5,
    });

  doc
    .fillColor('#FFFFFF')
    .fontSize(11)
    .font('Helvetica-Bold')
    .text(sale.saleNumber, invoiceBoxX, invoiceBoxY + 24, {
      width: invoiceBoxW,
      align: 'center',
    });

  // Issued date (below the invoice box)
  const issuedLabelY = invoiceBoxY + 56;
  doc
    .fillColor('#94A3B8')
    .fontSize(7)
    .font('Helvetica-Bold')
    .text('ISSUED', invoiceBoxX, issuedLabelY, {
      width: invoiceBoxW,
      align: 'right',
      characterSpacing: 1,
    });

  const issuedDate = issuedAt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const issuedTime = issuedAt.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  doc
    .fillColor('#1E293B')
    .fontSize(10)
    .font('Helvetica-Bold')
    .text(issuedDate, invoiceBoxX, issuedLabelY + 12, {
      width: invoiceBoxW,
      align: 'right',
    });

  doc
    .fillColor('#64748B')
    .fontSize(8)
    .font('Helvetica')
    .text(issuedTime, invoiceBoxX, issuedLabelY + 26, {
      width: invoiceBoxW,
      align: 'right',
    });

  // Void badge
  if (sale.status === 'void') {
    const badgeY = issuedLabelY + 44;
    doc
      .rect(invoiceBoxX + invoiceBoxW - 60, badgeY, 60, 18)
      .strokeColor('#FCA5A5')
      .lineWidth(0.75)
      .stroke();

    doc
      .fillColor('#B91C1C')
      .fontSize(7)
      .font('Helvetica-Bold')
      .text('VOIDED', invoiceBoxX + invoiceBoxW - 60, badgeY + 5, {
        width: 60,
        align: 'center',
        characterSpacing: 1,
      });
  }

  // Divider
  y = 175;
  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#CBD5E1')
    .lineWidth(0.75)
    .stroke();

  // ============ BILLED TO / COMPANY ============
  y += 20;
  const billedToY = y;
  const companyY = y;

  doc
    .fillColor('#94A3B8')
    .fontSize(7)
    .font('Helvetica-Bold')
    .text('BILLED TO', margin, billedToY, { characterSpacing: 1.2 });

  doc
    .fillColor('#0F172A')
    .fontSize(12)
    .font('Helvetica-Bold')
    .text(sale.student.fullName.trim() || 'No name recorded', margin, billedToY + 12);

  let studentY = billedToY + 30;
  doc.fontSize(9).font('Helvetica').fillColor('#475569');
  doc.text(
    `Student No: ${sale.student.studentNumber}`,
    margin,
    studentY,
  );
  studentY += 13;

  if (sale.student.phone) {
    doc.text(sale.student.phone, margin, studentY);
    studentY += 13;
  }
  if (sale.student.email) {
    doc.text(sale.student.email, margin, studentY);
    studentY += 13;
  }
  if (sale.student.address) {
    doc.text(sale.student.address, margin, studentY, {
      width: contentWidth / 2 - 20,
    });
  }

  // Company (right)
  const rightX = margin + contentWidth / 2;
  doc
    .fillColor('#94A3B8')
    .fontSize(7)
    .font('Helvetica-Bold')
    .text('COMPANY', rightX, companyY, {
      width: contentWidth / 2,
      align: 'right',
      characterSpacing: 1.2,
    });

  doc
    .fillColor('#0F172A')
    .fontSize(12)
    .font('Helvetica-Bold')
    .text(sale.student.company.name, rightX, companyY + 12, {
      width: contentWidth / 2,
      align: 'right',
    });

  doc
    .fillColor('#475569')
    .fontSize(9)
    .font('Helvetica')
    .text(
      `Code: ${sale.student.company.code}`,
      rightX,
      companyY + 30,
      {
        width: contentWidth / 2,
        align: 'right',
      }
    );

  // Divider
  y = Math.max(studentY + 30, companyY + 55);
  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#E2E8F0')
    .lineWidth(0.5)
    .stroke();

  // ============ ITEMS TABLE ============
  y += 18;

  // Column positions
  const col = {
    num: margin,
    item: margin + 25,
    qty: margin + 340,
    unit: margin + 390,
    amount: margin + 460,
  };
  const colWidths = {
    num: 25,
    item: 310,
    qty: 45,
    unit: 65,
    amount: 65,
  };

  // Header row
  doc
    .fillColor('#94A3B8')
    .fontSize(7)
    .font('Helvetica-Bold');

  doc.text('#', col.num, y, {
    width: colWidths.num,
    characterSpacing: 1,
  });
  doc.text('ITEM', col.item, y, { characterSpacing: 1 });
  doc.text('QTY', col.qty, y, {
    width: colWidths.qty,
    align: 'right',
    characterSpacing: 1,
  });
  doc.text('UNIT PRICE', col.unit, y, {
    width: colWidths.unit,
    align: 'right',
    characterSpacing: 1,
  });
  doc.text('AMOUNT', col.amount, y, {
    width: colWidths.amount,
    align: 'right',
    characterSpacing: 1,
  });

  y += 14;
  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#CBD5E1')
    .lineWidth(0.75)
    .stroke();
  y += 10;

  // Item rows
  const lineHeight = 24;
  for (let i = 0; i < sale.items.length; i++) {
    const line = sale.items[i];
    const rowTop = y;

    // Row number
    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor('#94A3B8')
      .text(String(i + 1).padStart(2, '0'), col.num, rowTop + 6, {
        width: colWidths.num,
      });

    // Item name + SKU
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .fillColor('#0F172A')
      .text(line.item.nameEn, col.item, rowTop + 2, {
        width: colWidths.item,
      });

    doc
      .fontSize(7)
      .font('Helvetica')
      .fillColor('#94A3B8')
      .text(line.item.sku, col.item, rowTop + 14, {
        width: colWidths.item,
      });

    // Quantity
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#334155')
      .text(String(line.quantity), col.qty, rowTop + 6, {
        width: colWidths.qty,
        align: 'right',
      });

    // Unit price
    doc.text(money(Number(line.unitPrice)), col.unit, rowTop + 6, {
      width: colWidths.unit,
      align: 'right',
    });

    // Amount
    doc
      .font('Helvetica-Bold')
      .fillColor('#0F172A')
      .text(money(Number(line.lineTotal)), col.amount, rowTop + 6, {
        width: colWidths.amount,
        align: 'right',
      });

    y += lineHeight;

    // Row divider
    doc
      .moveTo(margin, y - 6)
      .lineTo(pageWidth - margin, y - 6)
      .strokeColor('#F1F5F9')
      .lineWidth(0.4)
      .stroke();
  }

  // ============ TOTALS ============
  y += 14;
  const totalsX = pageWidth - margin - 200;
  const totalsWidth = 200;

  // Subtotal
  doc
    .fontSize(9)
    .font('Helvetica')
    .fillColor('#475569')
    .text('Subtotal', totalsX, y, { width: 100, align: 'left' });
  doc
    .fillColor('#1E293B')
    .text(money(Number(sale.subtotal)), totalsX, y, {
      width: totalsWidth,
      align: 'right',
    });
  y += 16;

  // Packing
  doc
    .fillColor('#475569')
    .font('Helvetica')
    .text('Packing charge', totalsX, y, { width: 100 });
  doc
    .fillColor('#1E293B')
    .text(money(Number(sale.packingCharge)), totalsX, y, {
      width: totalsWidth,
      align: 'right',
    });
  y += 20;

  // Total border
  doc
    .moveTo(totalsX, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#0F172A')
    .lineWidth(1.2)
    .stroke();
  y += 8;

  // Total
  doc
    .fontSize(11)
    .font('Helvetica-Bold')
    .fillColor('#0F172A')
    .text('TOTAL', totalsX, y, { width: 100 });
  doc
    .fontSize(16)
    .text(money(Number(sale.grandTotal)), totalsX, y, {
      width: totalsWidth,
      align: 'right',
    });

  // ============ FOOTER ============
  const footerY = doc.page.height - 90;

  doc
    .moveTo(margin, footerY)
    .lineTo(pageWidth - margin, footerY)
    .strokeColor('#E2E8F0')
    .lineWidth(0.5)
    .stroke();

  doc
    .fontSize(9)
    .font('Helvetica-Bold')
    .fillColor('#1E293B')
    .text('Thank you for your purchase!', margin, footerY + 12);

  doc
    .fontSize(8)
    .font('Helvetica')
    .fillColor('#64748B')
    .text(
      'We appreciate your business. Please keep this invoice for your records.',
      margin,
      footerY + 26,
      { width: contentWidth / 2 - 10 }
    );

  // Right side: contact
  doc
    .fontSize(9)
    .font('Helvetica-Bold')
    .fillColor('#1E293B')
    .text('Need help?', margin + contentWidth / 2, footerY + 12, {
      width: contentWidth / 2,
      align: 'right',
    });

  const contactLine = [business.phone, business.email]
    .filter(Boolean)
    .join('  ·  ');
  if (contactLine) {
    doc
      .fontSize(8)
      .font('Helvetica')
      .fillColor('#64748B')
      .text(contactLine, margin + contentWidth / 2, footerY + 26, {
        width: contentWidth / 2,
        align: 'right',
      });
  }

  // Bottom line
  doc
    .fontSize(7)
    .font('Helvetica')
    .fillColor('#94A3B8');
  doc.text(
    'This is a system-generated invoice.',
    margin,
    doc.page.height - 40,
    {
      width: contentWidth / 2,
      characterSpacing: 0.8,
    }
  );
  doc.text(
    `Issued by ${sale.creator?.displayName ?? 'system'}`,
    margin + contentWidth / 2,
    doc.page.height - 40,
    {
      width: contentWidth / 2,
      align: 'right',
      characterSpacing: 0.8,
    }
  );

  doc.end();

  await new Promise<void>((resolve) => {
    doc.on('end', () => resolve());
  });

  const buffer = Buffer.concat(chunks);
  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');
  const filename = `${safeName}_Invoice_${sale.saleNumber}.pdf`;

  return { buffer, filename };
}
