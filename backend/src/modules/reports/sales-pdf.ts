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

export async function buildSalesPdf(
  companyId: string,
  from: string,
  to: string
): Promise<{ buffer: Buffer; filename: string; rowCount: number } | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
  });
  if (!company) throw new Error('Company not found');

  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);

  const sales = await prisma.sale.findMany({
    where: {
      companyId,
      status: 'completed',
      completedAt: { gte: fromDate, lte: toDate },
    },
    orderBy: { completedAt: 'desc' },
    include: {
      student: {
        select: { studentNumber: true, fullName: true },
      },
      items: {
        include: {
          item: { select: { nameEn: true, sku: true } },
        },
      },
    },
  });

  if (sales.length === 0) return null;

  const business = await getBusinessInfo();
  const exportedAt = new Date();

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 40, left: 45, right: 45 },
    bufferPages: true,
    info: {
      Title: `Sales Report — ${company.name}`,
      Author: business.name,
      CreationDate: exportedAt,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const pageWidth = 595.28;
  const margin = 45;
  const contentWidth = pageWidth - margin * 2;

  // ---------- HEADER ----------
  doc
    .fontSize(20)
    .fillColor('#0F172A')
    .font('Helvetica-Bold')
    .text(business.name, margin, 40);

  let y = 66;
  doc.fontSize(9).font('Helvetica').fillColor('#64748B');
  const contactLine = [business.address, business.phone, business.email]
    .filter(Boolean)
    .join('   ·   ');
  if (contactLine) {
    doc.text(contactLine, margin, y);
    y += 14;
  }

  // Divider
  y += 4;
  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#CBD5E1')
    .lineWidth(0.75)
    .stroke();
  y += 16;

  // Report title
  doc
    .fontSize(14)
    .font('Helvetica-Bold')
    .fillColor('#0F172A')
    .text(`Sales Report — ${company.name} (${company.code})`, margin, y);
  y += 20;

  // Meta line
  doc.fontSize(9).font('Helvetica').fillColor('#64748B');
  const metaLine = `Date range: ${from}  →  ${to}     ·     Exported: ${exportedAt.toLocaleString(
    'en-GB',
    {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }
  )}`;
  doc.text(metaLine, margin, y);
  y += 20;

  // ---------- COLUMNS ----------
  // Layout: Bill# | Student | Date | Items | Total
  const colX = {
    bill: margin,
    student: margin + 95,
    date: margin + 275,
    items: margin + 360,
    total: margin + 445,
  };
  const colW = {
    bill: 90,
    student: 175,
    date: 80,
    items: 80,
    total: 60,
  };

  // Header row
  doc.fillColor('#FFFFFF').rect(margin, y, contentWidth, 22).fill('#0F172A');
  doc.fillColor('#FFFFFF').fontSize(8).font('Helvetica-Bold');
  const headerY = y + 7;
  doc.text('BILL', colX.bill + 6, headerY, { width: colW.bill, lineBreak: false });
  doc.text('STUDENT', colX.student, headerY, { width: colW.student, lineBreak: false });
  doc.text('DATE', colX.date, headerY, { width: colW.date, lineBreak: false });
  doc.text('ITEMS', colX.items, headerY, { width: colW.items, align: 'right', lineBreak: false });
  doc.text('TOTAL', colX.total, headerY, { width: colW.total, align: 'right', lineBreak: false });
  y += 22;

  // ---------- ROWS ----------
  doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');

  let totalValue = 0;
  let totalItems = 0;

  const rowHeight = 22;

  for (const sale of sales) {
    // New page if needed
    if (y + rowHeight > doc.page.height - 80) {
      doc.addPage();
      y = 40;
    }

    // Zebra row background
    if (sales.indexOf(sale) % 2 === 1) {
      doc.rect(margin, y, contentWidth, rowHeight).fill('#F8FAFC');
    }

    const itemsCount = sale.items.reduce((sum, line) => sum + line.quantity, 0);
    totalItems += itemsCount;
    totalValue += Number(sale.grandTotal);

    const dateStr = (sale.completedAt ?? sale.createdAt).toLocaleDateString(
      'en-GB',
      { day: '2-digit', month: 'short', year: '2-digit' }
    );

    doc.fillColor('#0F172A');
    doc.font('Helvetica').fontSize(7.5);
    doc.text(sale.saleNumber, colX.bill + 6, y + 7, {
      width: colW.bill,
      lineBreak: false,
    });

    // Student name (may truncate)
    const studentName = sale.student.fullName.trim() || 'No name recorded';
    const studentText = `${studentName}  ·  ${sale.student.studentNumber}`;
    doc.text(studentText, colX.student, y + 7, {
      width: colW.student,
      lineBreak: false,
      ellipsis: true,
    });

    doc.text(dateStr, colX.date, y + 7, {
      width: colW.date,
      lineBreak: false,
    });

    doc.text(String(itemsCount), colX.items, y + 7, {
      width: colW.items,
      align: 'right',
      lineBreak: false,
    });

    doc.font('Helvetica-Bold').text(money(Number(sale.grandTotal)), colX.total, y + 7, {
      width: colW.total,
      align: 'right',
      lineBreak: false,
    });

    // Row divider
    doc
      .moveTo(margin, y + rowHeight)
      .lineTo(pageWidth - margin, y + rowHeight)
      .strokeColor('#E2E8F0')
      .lineWidth(0.4)
      .stroke();

    y += rowHeight;
  }

  // ---------- TOTALS ----------
  y += 6;
  if (y + 40 > doc.page.height - 40) {
    doc.addPage();
    y = 40;
  }

  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#0F172A')
    .lineWidth(1.2)
    .stroke();
  y += 10;

  doc.fontSize(10).font('Helvetica-Bold').fillColor('#0F172A');
  doc.text(`${sales.length} bills  ·  ${totalItems} items`, margin, y);
  doc.text(money(totalValue), colX.total, y, {
    width: colW.total,
    align: 'right',
  });

  y += 18;

  // ---------- FOOTER ----------
  const footer = [
    `This report was generated from ${business.name}'s Bookshop Management System.`,
    contactLine ? `Contact: ${contactLine}` : null,
  ]
    .filter(Boolean)
    .join('   ·   ');

  doc.fontSize(7.5).font('Helvetica').fillColor('#94A3B8');
  doc.text(footer, margin, doc.page.height - 55, {
    width: contentWidth,
    align: 'center',
    lineBreak: true,
  });

  // Page numbers if more than one page
  const pages = doc.bufferedPageRange();
  if (pages.count > 1) {
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#94A3B8')
        .text(
          `Page ${i + 1} of ${pages.count}`,
          margin,
          doc.page.height - 25,
          { width: contentWidth, align: 'center', lineBreak: false }
        );
    }
  }

  doc.end();

  await new Promise<void>((resolve) => {
    doc.on('end', () => resolve());
  });

  const buffer = Buffer.concat(chunks);

  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');
  const filename = `${safeName}_${company.code}_Sales_${from}_to_${to}.pdf`;

  return {
    buffer,
    filename,
    rowCount: sales.length,
  };
}
