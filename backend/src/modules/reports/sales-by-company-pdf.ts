import PDFDocument from 'pdfkit';
import { prisma } from '../../config/database.js';
import { getSalesByCompanyData } from './sales-by-company-data.js';

interface BusinessInfo {
  name: string;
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
    address: value.address ?? null,
    phone: value.phone ?? null,
    email: value.email ?? null,
  };
}

function money(value: number): string {
  return `Rs ${value.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function buildSalesByCompanyPdf(
  from: string,
  to: string,
  companyIds?: string[]
): Promise<{ buffer: Buffer; filename: string; rowCount: number }> {
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);
  const data = await getSalesByCompanyData(fromDate, toDate, companyIds);
  const business = await getBusinessInfo();
  const exportedAt = new Date();

  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: 35, bottom: 45, left: 38, right: 38 },
    bufferPages: true,
    info: {
      Title: 'Sales by Company Report',
      Author: business.name,
      CreationDate: exportedAt,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const pageWidth = 841.89;
  const margin = 38;
  const contentWidth = pageWidth - margin * 2;

  doc.font('Helvetica-Bold').fontSize(19).fillColor('#0F172A')
    .text(business.name, margin, 35);

  let y = 61;
  const contact = [business.address, business.phone, business.email]
    .filter(Boolean)
    .join('   ·   ');

  if (contact) {
    doc.font('Helvetica').fontSize(8).fillColor('#64748B')
      .text(contact, margin, y, { width: contentWidth });
    y += 14;
  }

  y += 8;
  doc.moveTo(margin, y).lineTo(pageWidth - margin, y)
    .strokeColor('#CBD5E1').lineWidth(0.7).stroke();
  y += 15;

  doc.font('Helvetica-Bold').fontSize(14).fillColor('#0F172A')
    .text('Sales by Company Report', margin, y);
  y += 20;

  doc.font('Helvetica').fontSize(9).fillColor('#64748B')
    .text(`Date range: ${from} to ${to}`, margin, y);
  doc.text(`Exported: ${exportedAt.toLocaleString('en-GB')}`,
    margin, y, { width: contentWidth, align: 'right' });
  y += 25;

  // Summary figures
  const summary = [
    `Completed sales: ${data.totals.salesCount.toLocaleString()}`,
    `Items: ${money(data.totals.itemsRevenue)}`,
    `Packing: ${money(data.totals.packingRevenue)}`,
    `Total revenue: ${money(data.totals.totalRevenue)}`,
  ];

  const summaryWidth = contentWidth / summary.length;
  summary.forEach((item, index) => {
    const x = margin + index * summaryWidth;
    doc.roundedRect(x, y, summaryWidth - 8, 34, 5)
      .fillColor('#F1F5F9').fill();
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A')
      .text(item, x + 7, y + 12, {
        width: summaryWidth - 22,
        lineBreak: false,
      });
  });
  y += 49;

  const columns = [
    { title: 'Company', x: margin, width: 170, align: 'left' as const },
    { title: 'Code', x: margin + 170, width: 75, align: 'left' as const },
    { title: 'Sales', x: margin + 245, width: 55, align: 'right' as const },
    { title: 'Items Revenue', x: margin + 300, width: 120, align: 'right' as const },
    { title: 'Packing Revenue', x: margin + 420, width: 120, align: 'right' as const },
    { title: 'Total Revenue', x: margin + 540, width: 125, align: 'right' as const },
    { title: 'Average Sale', x: margin + 665, width: 100, align: 'right' as const },
  ];

  const drawTableHeader = () => {
    doc.rect(margin, y, contentWidth, 23).fillColor('#E2E8F0').fill();
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A');
    for (const column of columns) {
      doc.text(column.title, column.x + 4, y + 7, {
        width: column.width - 8,
        align: column.align,
        lineBreak: false,
      });
    }
    y += 23;
  };

  drawTableHeader();

  for (const company of data.rows) {
    if (y + 24 > doc.page.height - 65) {
      doc.addPage();
      y = 38;
      drawTableHeader();
    }

    const values = [
      company.companyName,
      company.companyCode,
      company.salesCount.toLocaleString(),
      money(company.itemsRevenue),
      money(company.packingRevenue),
      money(company.totalRevenue),
      money(company.avgSaleValue),
    ];

    doc.font('Helvetica').fontSize(8).fillColor('#334155');
    values.forEach((value, index) => {
      const column = columns[index];
      doc.text(value, column.x + 4, y + 7, {
        width: column.width - 8,
        align: column.align,
        lineBreak: false,
        ellipsis: true,
      });
    });

    doc.moveTo(margin, y + 23).lineTo(pageWidth - margin, y + 23)
      .strokeColor('#E2E8F0').lineWidth(0.4).stroke();
    y += 24;
  }

  if (y + 28 > doc.page.height - 65) {
    doc.addPage();
    y = 38;
  }

  doc.rect(margin, y, contentWidth, 26).fillColor('#F1F5F9').fill();
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A');

  const totalValues = [
    'TOTAL',
    `${data.rows.length} companies`,
    data.totals.salesCount.toLocaleString(),
    money(data.totals.itemsRevenue),
    money(data.totals.packingRevenue),
    money(data.totals.totalRevenue),
    '',
  ];

  totalValues.forEach((value, index) => {
    const column = columns[index];
    doc.text(value, column.x + 4, y + 8, {
      width: column.width - 8,
      align: column.align,
      lineBreak: false,
    });
  });

  const pages = doc.bufferedPageRange();
  for (let index = 0; index < pages.count; index++) {
    doc.switchToPage(index);
    doc.font('Helvetica').fontSize(7).fillColor('#94A3B8')
      .text(
        `Generated from ${business.name}'s Bookshop Management System`,
        margin,
        doc.page.height - 31,
        { width: contentWidth, align: 'left', lineBreak: false }
      );
    doc.text(`Page ${index + 1} of ${pages.count}`,
      margin, doc.page.height - 31, {
        width: contentWidth,
        align: 'right',
        lineBreak: false,
      });
  }

  const pdfFinished = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  doc.end();
  await pdfFinished;

  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');

  return {
    buffer: Buffer.concat(chunks),
    filename: `${safeName}_Sales_By_Company_${from}_to_${to}.pdf`,
    rowCount: data.rows.length,
  };
}
