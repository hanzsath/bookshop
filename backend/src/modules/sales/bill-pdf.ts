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

  // ============ A4 INVOICE LAYOUT ============

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const margin = 35;
  const contentWidth = pageWidth - margin * 2;

  const centerText = (
    value: string,
    top: number,
    size: number,
    font: string,
    color: string,
  ) => {
    doc
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(value, margin, top, {
        width: contentWidth,
        align: 'center',
        lineBreak: false,
      });
  };

  const drawField = (
    label: string,
    value: string,
    x: number,
    top: number,
    width: number,
  ) => {
    doc
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .fillColor('#64748B')
      .text(label.toUpperCase(), x, top, {
        width,
        lineBreak: false,
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#0F172A')
      .text(value, x, top + 9, {
        width,
        lineBreak: false,
      });
  };

  const fitText = (
    value: string,
    width: number,
    font: string,
    size: number,
  ): string => {
    doc.font(font).fontSize(size);

    let result = value || '';
    while (result.length > 0 && doc.widthOfString(result) > width) {
      result = result.slice(0, -1);
    }

    if (result !== value && result.length > 3) {
      result = result.slice(0, -3) + '...';
    }

    return result;
  };

  // ============ BUSINESS HEADER ============

  let y = 25;

  centerText(business.name, y, 21, 'Helvetica-Bold', '#0F172A');
  y += 25;

  if (business.tagline) {
    centerText(business.tagline, y, 9, 'Helvetica', '#475569');
    y += 15;
  }

  const businessContact = [
    business.address,
    business.phone,
    business.email,
  ].filter(Boolean).join('  |  ');

  if (businessContact) {
    centerText(businessContact, y, 7.5, 'Helvetica', '#64748B');
    y += 15;
  }

  y += 3;

  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#CBD5E1')
    .lineWidth(0.8)
    .stroke();

  // ============ INVOICE TITLE ============

  y += 10;

  centerText('STUDENT SALES INVOICE', y, 12, 'Helvetica-Bold', '#0F172A');

  if (sale.status === 'void') {
    centerText('VOIDED INVOICE', y + 15, 8, 'Helvetica-Bold', '#B91C1C');
    y += 15;
  }

  y += 23;

  // ============ STUDENT DETAILS ============

  const halfWidth = contentWidth / 2;

  drawField(
    'Student Number',
    sale.student.studentNumber,
    margin,
    y,
    halfWidth - 10,
  );

  // Intentionally blank when no student name is recorded.
  drawField(
    'Student Name',
    sale.student.fullName.trim(),
    margin + halfWidth,
    y,
    halfWidth,
  );

  y += 31;

  // ============ INVOICE DETAILS ============

  const gap = 12;
  const fieldWidth = (contentWidth - gap) / 2;

  drawField(
    'Company Name',
    sale.student.company.name,
    margin,
    y,
    fieldWidth,
  );

  drawField(
    'Invoice Number',
    sale.saleNumber,
    margin + fieldWidth + gap,
    y,
    fieldWidth,
  );

  y += 29;

  drawField(
    'Company ID',
    sale.student.company.code,
    margin,
    y,
    fieldWidth,
  );

  drawField(
    'Issued By',
    sale.creator?.displayName ?? 'system',
    margin + fieldWidth + gap,
    y,
    fieldWidth,
  );

  y += 29;

  const issuedDate = issuedAt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  drawField('Invoice Date', issuedDate, margin, y, fieldWidth);

  y += 25;

  doc
    .moveTo(margin, y)
    .lineTo(pageWidth - margin, y)
    .strokeColor('#CBD5E1')
    .lineWidth(0.6)
    .stroke();

  // ============ COMPACT TWO-COLUMN ITEM TABLE ============

  y += 9;

  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#0F172A')
    .text('PURCHASED ITEMS', margin, y);

  y += 16;

  const columnGap = 12;
  const tableWidth = (contentWidth - columnGap) / 2;

  const leftItems = sale.items.slice(0, Math.ceil(sale.items.length / 2));
  const rightItems = sale.items.slice(Math.ceil(sale.items.length / 2));

  const maxRows = Math.max(leftItems.length, rightItems.length, 1);

  const footerY = pageHeight - 112;
  const tableHeaderY = y;
  const rowStartY = tableHeaderY + 18;
  const availableTableHeight = footerY - rowStartY - 4;

  // Fit approximately 50 items while keeping rows readable.
  const rowHeight = Math.min(15, availableTableHeight / maxRows);
  const itemFontSize = rowHeight < 10 ? 6 : 7.2;

  const drawItemColumn = (
    items: typeof sale.items,
    x: number,
  ) => {
    const skuWidth = 31;
    const qtyWidth = 25;
    const amountWidth = 68;
    const itemWidth = tableWidth - skuWidth - qtyWidth - amountWidth;

    const columns = {
      sku: x,
      item: x + skuWidth,
      qty: x + skuWidth + itemWidth,
      amount: x + skuWidth + itemWidth + qtyWidth,
    };

    // Table heading
    doc
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .fillColor('#64748B');

    doc.text('SKU', columns.sku, tableHeaderY, {
      width: skuWidth - 2,
      lineBreak: false,
    });

    doc.text('ITEM NAME', columns.item, tableHeaderY, {
      width: itemWidth - 3,
      lineBreak: false,
    });

    doc.text('QTY', columns.qty, tableHeaderY, {
      width: qtyWidth - 2,
      align: 'right',
      lineBreak: false,
    });

    doc.text('TOTAL', columns.amount, tableHeaderY, {
      width: amountWidth,
      align: 'right',
      lineBreak: false,
    });

    doc
      .moveTo(x, tableHeaderY + 13)
      .lineTo(x + tableWidth, tableHeaderY + 13)
      .strokeColor('#94A3B8')
      .lineWidth(0.6)
      .stroke();

    items.forEach((line, index) => {
      const rowY = rowStartY + index * rowHeight;

      const sku = fitText(
        line.item.sku ?? '',
        skuWidth - 3,
        'Helvetica',
        itemFontSize,
      );

      const itemName = fitText(
        line.item.nameEn ?? '',
        itemWidth - 4,
        'Helvetica',
        itemFontSize,
      );

      doc
        .font('Helvetica')
        .fontSize(itemFontSize)
        .fillColor('#334155');

      doc.text(sku, columns.sku, rowY, {
        width: skuWidth - 3,
        lineBreak: false,
      });

      doc.text(itemName, columns.item, rowY, {
        width: itemWidth - 4,
        lineBreak: false,
      });

      doc.text(String(line.quantity), columns.qty, rowY, {
        width: qtyWidth - 2,
        align: 'right',
        lineBreak: false,
      });

      doc
        .font('Helvetica-Bold')
        .fontSize(itemFontSize)
        .fillColor('#0F172A')
        .text(
          money(Number(line.lineTotal)),
          columns.amount,
          rowY,
          {
            width: amountWidth,
            align: 'right',
            lineBreak: false,
          },
        );

      doc
        .moveTo(x, rowY + rowHeight - 2)
        .lineTo(x + tableWidth, rowY + rowHeight - 2)
        .strokeColor('#E2E8F0')
        .lineWidth(0.35)
        .stroke();
    });
  };

  drawItemColumn(leftItems, margin);
  drawItemColumn(rightItems, margin + tableWidth + columnGap);

  // ============ TOTALS AND FOOTER ============

  doc
    .moveTo(margin, footerY)
    .lineTo(pageWidth - margin, footerY)
    .strokeColor('#CBD5E1')
    .lineWidth(0.8)
    .stroke();

  const totalsX = pageWidth - margin - 190;
  const totalsWidth = 190;
  let totalsY = footerY + 8;

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#475569')
    .text('Subtotal', totalsX, totalsY, {
      width: 90,
      lineBreak: false,
    });

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#1E293B')
    .text(money(Number(sale.subtotal)), totalsX, totalsY, {
      width: totalsWidth,
      align: 'right',
      lineBreak: false,
    });

  totalsY += 13;

  const packingCharge = Number(sale.packingCharge);

  if (packingCharge > 0) {
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#475569')
      .text('Packing charge', totalsX, totalsY, {
        width: 90,
        lineBreak: false,
      });

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#1E293B')
      .text(money(packingCharge), totalsX, totalsY, {
        width: totalsWidth,
        align: 'right',
        lineBreak: false,
      });

    totalsY += 13;
  }

  doc
    .moveTo(totalsX, totalsY + 2)
    .lineTo(pageWidth - margin, totalsY + 2)
    .strokeColor('#0F172A')
    .lineWidth(0.9)
    .stroke();

  totalsY += 8;

  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0F172A')
    .text('TOTAL', totalsX, totalsY, {
      width: 90,
      lineBreak: false,
    });

  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#0F172A')
    .text(money(Number(sale.grandTotal)), totalsX, totalsY - 2, {
      width: totalsWidth,
      align: 'right',
      lineBreak: false,
    });

  centerText(
    'Thank you for your purchase!',
    pageHeight - 65,
    9,
    'Helvetica-Bold',
    '#334155',
  );

  // ============ END OF INVOICE LAYOUT ============
  doc.end();

  await new Promise<void>((resolve) => {
    doc.on('end', () => resolve());
  });

  const buffer = Buffer.concat(chunks);
  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');
  const filename = `${safeName}_Invoice_${sale.saleNumber}.pdf`;

  return { buffer, filename };
}
