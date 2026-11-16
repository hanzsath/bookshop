import PDFDocument from 'pdfkit';
import { prisma } from '../../config/database.js';

export type OtherInvoiceTemplate = 'classic' | 'compact';

function money(value: unknown): string {
  const amount = Number(value);
  return `Rs. ${amount.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function buildOtherInvoicePdf(
  invoiceId: string,
  template: OtherInvoiceTemplate,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const invoice = await prisma.otherInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      items: {
        orderBy: { skuSnapshot: 'asc' },
      },
    },
  });

  if (!invoice) return null;

  const compact = template === 'compact';
  const margin = compact ? 28 : 42;
  const doc = new PDFDocument({
    size: compact ? 'A5' : 'A4',
    margins: { top: margin, bottom: margin, left: margin, right: margin },
    info: {
      Title: `Invoice ${invoice.invoiceNumber}`,
      Author: invoice.businessName,
      CreationDate: new Date(),
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const contentWidth = doc.page.width - margin * 2;
  const color = compact ? '#334155' : '#1e3a8a';
  const small = compact ? 8 : 9;
  const heading = compact ? 16 : 20;

  doc.fillColor(color).font('Helvetica-Bold').fontSize(heading)
    .text(invoice.businessName, margin, margin, { width: contentWidth });
  doc.moveDown(0.25);
  doc.fillColor('#64748b').font('Helvetica').fontSize(small);
  [
    invoice.businessAddress,
    invoice.businessPhone,
    invoice.businessEmail,
  ].filter(Boolean).forEach((value) => doc.text(value!, { width: contentWidth }));

  doc.moveDown(compact ? 0.8 : 1.2);
  const headerTop = doc.y;
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(compact ? 14 : 18)
    .text('INVOICE', margin, headerTop);
  doc.font('Helvetica-Bold').fontSize(small).text(invoice.invoiceNumber, margin, doc.y + 2);
  doc.font('Helvetica').fillColor('#475569').fontSize(small)
    .text(`Date: ${invoice.invoiceDate.toISOString().slice(0, 10)}`, margin, doc.y + 3);
  doc.text(`Status: ${invoice.status.toUpperCase()}`, margin, doc.y + 2);

  const customerTop = headerTop;
  const customerWidth = contentWidth * 0.48;
  const customerX = margin + contentWidth - customerWidth;
  doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(small)
    .text('BILL TO', customerX, customerTop, { width: customerWidth });
  doc.fillColor('#0f172a').font('Helvetica').fontSize(small + 1)
    .text(invoice.customerName || 'Walk-in customer', customerX, doc.y + 4, {
      width: customerWidth,
    });
  if (invoice.customerPhone) {
    doc.fillColor('#475569').fontSize(small)
      .text(invoice.customerPhone, customerX, doc.y + 2, { width: customerWidth });
  }
  if (invoice.outletAddress) {
    doc.fillColor('#475569').fontSize(small)
      .text(invoice.outletAddress, customerX, doc.y + 2, { width: customerWidth });
  }

  let y = Math.max(doc.y, customerTop + (compact ? 78 : 92)) + (compact ? 12 : 18);
  const itemWidth = contentWidth * 0.48;
  const quantityWidth = contentWidth * 0.12;
  const unitWidth = contentWidth * 0.18;
  const totalWidth = contentWidth - itemWidth - quantityWidth - unitWidth;
  const columns = [
    { label: 'ITEM', x: margin, width: itemWidth, align: 'left' as const },
    { label: 'QTY', x: margin + itemWidth, width: quantityWidth, align: 'right' as const },
    { label: 'PRICE', x: margin + itemWidth + quantityWidth, width: unitWidth, align: 'right' as const },
    { label: 'TOTAL', x: margin + itemWidth + quantityWidth + unitWidth, width: totalWidth, align: 'right' as const },
  ];

  const drawTableHeader = () => {
    doc.rect(margin, y, contentWidth, compact ? 20 : 24).fill('#eff6ff');
    columns.forEach((column) => {
      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(small - 1)
        .text(column.label, column.x + 5, y + 6, {
          width: column.width - 10,
          align: column.align,
          lineBreak: false,
        });
    });
    y += compact ? 20 : 24;
  };

  drawTableHeader();
  for (const [index, line] of invoice.items.entries()) {
    const rowHeight = compact ? 25 : 30;
    if (y + rowHeight > doc.page.height - margin - 125) {
      doc.addPage();
      y = margin;
      drawTableHeader();
    }

    if (index % 2 === 0) {
      doc.rect(margin, y, contentWidth, rowHeight).fill('#f8fafc');
    }
    const values = [
      line.nameEnSnapshot,
      String(line.quantity),
      money(line.unitSellingPrice),
      money(line.lineTotal),
    ];
    columns.forEach((column, columnIndex) => {
      doc.fillColor('#0f172a')
        .font(columnIndex === 0 ? 'Helvetica' : 'Helvetica')
        .fontSize(small)
        .text(values[columnIndex], column.x + 5, y + 7, {
          width: column.width - 10,
          align: column.align,
          lineBreak: false,
          ellipsis: true,
        });
    });
    y += rowHeight;
  }

  y += compact ? 12 : 18;
  const totalX = margin + contentWidth * 0.48;
  const amountWidth = contentWidth * 0.52;
  const totals: Array<[string, string, boolean]> = [
    ['Subtotal', money(invoice.subtotal), false],
    [`Discount (${invoice.discountPercent}%)`, `- ${money(invoice.discountAmount)}`, false],
    ['Packing charge', money(invoice.packingCharge), false],
    ['Grand total', money(invoice.grandTotal), true],
  ];

  totals.forEach(([label, amount, prominent]) => {
    const fontSize = prominent ? (compact ? 11 : 13) : small;
    if (prominent) {
      doc.moveTo(totalX, y - 4).lineTo(margin + contentWidth, y - 4)
        .strokeColor('#cbd5e1').stroke();
    }
    doc.fillColor(prominent ? '#0f172a' : '#475569')
      .font(prominent ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(fontSize)
      .text(label, totalX, y, { width: amountWidth * 0.55 });
    doc.text(amount, totalX + amountWidth * 0.55, y, {
      width: amountWidth * 0.45,
      align: 'right',
    });
    y += prominent ? 24 : 18;
  });

  if (invoice.businessSalesPersonName) {
    y += 14;
    doc.fillColor('#64748b').font('Helvetica').fontSize(small)
      .text(`Salesperson: ${invoice.businessSalesPersonName}`, margin, y, {
        width: contentWidth,
      });
  }

  const completed = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });
  doc.end();
  await completed;

  const safeNumber = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    buffer: Buffer.concat(chunks),
    filename: `${safeNumber}_${template}.pdf`,
  };
}
