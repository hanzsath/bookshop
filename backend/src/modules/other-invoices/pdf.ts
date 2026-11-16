import PDFDocument from 'pdfkit';
import { getOtherInvoiceDocumentData } from './export-data.js';
import {
  decimal,
  hasBankDetails,
  hasDiscount,
  invoiceTableHeaders,
  marketPriceDifference,
  type OtherInvoiceDocumentData,
} from './document-data.js';

const PAGE_MARGIN = 40;
const FOOTER_SPACE = 34;
const SUMMARY_RESERVE = 290;

function money(value: unknown): string {
  return `Rs. ${Number(value).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function invoiceDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function safeInvoiceNumber(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '_');
}

function tableColumns(
  left: number,
  width: number,
  includeMarketPrice: boolean,
) {
  const widths = includeMarketPrice
    ? [32, 180, 75, 75, 75, width - 437]
    : [32, 225, 85, 85, width - 427];
  const labels = invoiceTableHeaders(includeMarketPrice);
  let x = left;
  return widths.map((columnWidth, index) => {
    const column = {
      label: labels[index],
      x,
      width: columnWidth,
      align: index === 1 ? 'left' as const : 'right' as const,
    };
    x += columnWidth;
    return column;
  });
}

function drawTableHeader(
  doc: PDFKit.PDFDocument,
  y: number,
  columns: ReturnType<typeof tableColumns>,
  left: number,
  width: number,
): number {
  const height = 28;
  doc.rect(left, y, width, height).fill('#eaf0f8');
  columns.forEach((column) => {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155')
      .text(column.label, column.x + 4, y + 9, {
        width: column.width - 8,
        align: column.align,
        lineBreak: false,
        ellipsis: true,
      });
  });
  return y + height;
}

function drawPageHeader(
  doc: PDFKit.PDFDocument,
  data: OtherInvoiceDocumentData,
): number {
  const { invoice } = data;
  const width = doc.page.width - PAGE_MARGIN * 2;
  doc.font('Helvetica-Bold').fontSize(19).fillColor('#0f172a')
    .text('INVOICE', PAGE_MARGIN, 28, { width, align: 'center' });

  const logoX = PAGE_MARGIN;
  const logoY = 58;
  if (data.logo) {
    doc.image(data.logo.buffer, logoX, logoY, {
      fit: [74, 54],
      align: 'center',
      valign: 'center',
    });
  }

  const businessX = PAGE_MARGIN + 92;
  const businessWidth = width - 92;
  let businessY = 59;
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f172a')
    .text(invoice.businessName, businessX, businessY, { width: businessWidth });
  businessY = doc.y + 3;
  const businessLines = [
    invoice.businessAddress,
    invoice.businessPhone,
    invoice.businessEmail,
  ].filter((value): value is string => Boolean(value?.trim()));
  for (const line of businessLines) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569')
      .text(line, businessX, businessY, { width: businessWidth });
    businessY = doc.y + 2;
  }

  const detailY = Math.max(125, businessY + 8);
  const gap = 12;
  const detailWidth = (width - gap) / 2;
  const rightX = PAGE_MARGIN + detailWidth + gap;
  const name = invoice.customerName || 'Walk-in customer';
  const nameY = detailY + 23;
  const nameWidth = detailWidth - 20;
  const outletLines = [invoice.outletAddress, invoice.customerPhone]
    .filter((value): value is string => Boolean(value?.trim()));
  doc.font('Helvetica-Bold').fontSize(10);
  const nameHeight = doc.heightOfString(name, { width: nameWidth });
  let detailHeight = nameY + nameHeight + 3 - detailY;
  for (const line of outletLines) {
    doc.font('Helvetica').fontSize(8);
    detailHeight += doc.heightOfString(line, { width: nameWidth }) + 2;
  }
  detailHeight = Math.max(68, detailHeight + 7);
  doc.roundedRect(PAGE_MARGIN, detailY, detailWidth, detailHeight, 5)
    .fill('#f8fafc');
  doc.roundedRect(rightX, detailY, detailWidth, detailHeight, 5)
    .fill('#f8fafc');

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748b')
    .text('OUTLET', PAGE_MARGIN + 10, detailY + 9);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a')
    .text(name, PAGE_MARGIN + 10, nameY, { width: nameWidth });
  let customerY = doc.y + 3;
  for (const line of outletLines) {
    doc.font('Helvetica').fontSize(8).fillColor('#475569')
      .text(line, PAGE_MARGIN + 10, customerY, { width: nameWidth });
    customerY = doc.y + 2;
  }

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748b')
    .text('INVOICE DETAILS', rightX + 10, detailY + 9);
  doc.font('Helvetica').fontSize(9).fillColor('#334155')
    .text(`Invoice Number  ${invoice.invoiceNumber}`, rightX + 10, detailY + 25, {
      width: detailWidth - 20,
      lineBreak: false,
      ellipsis: true,
    })
    .text(`Invoice Date  ${invoiceDate(invoice.invoiceDate)}`, rightX + 10, detailY + 43);

  const tableY = detailY + detailHeight + 12;
  doc.moveTo(PAGE_MARGIN, tableY - 5).lineTo(PAGE_MARGIN + width, tableY - 5)
    .strokeColor('#cbd5e1').lineWidth(0.7).stroke();
  return tableY;
}

function drawTotals(
  doc: PDFKit.PDFDocument,
  data: OtherInvoiceDocumentData,
  includeMarketPrice: boolean,
  y: number,
): number {
  const { invoice } = data;
  const left = PAGE_MARGIN + (doc.page.width - PAGE_MARGIN * 2) * 0.48;
  const width = doc.page.width - PAGE_MARGIN - left;
  const rows: Array<{ label: string; value: string; prominent?: boolean }> = [
    { label: 'Items subtotal', value: money(invoice.subtotal) },
  ];

  if (hasDiscount(data)) {
    rows.push({
      label: `Discount (${decimal(invoice.discountPercent).toFixed(2)}%)`,
      value: `− ${money(invoice.discountAmount)}`,
    });
  }
  if (decimal(invoice.packingCharge).gt(0)) {
    rows.push({ label: 'Packing Price', value: money(invoice.packingCharge) });
  }
  if (includeMarketPrice) {
    const difference = marketPriceDifference(data);
    if (difference) {
      rows.push({
        label: 'Market Price Difference / Estimated Profit',
        value: money(difference),
      });
    }
  }
  rows.push({ label: 'Grand Total', value: money(invoice.grandTotal), prominent: true });

  rows.forEach((row) => {
    if (row.prominent) {
      doc.moveTo(left, y - 5).lineTo(left + width, y - 5)
        .strokeColor('#94a3b8').lineWidth(0.8).stroke();
    }
    const fontSize = row.prominent ? 12 : 8.5;
    doc.font(row.prominent ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(fontSize);
    const labelWidth = width * 0.66;
    const labelHeight = doc.heightOfString(row.label, { width: labelWidth });
    const rowHeight = Math.max(row.prominent ? 18 : 14, labelHeight);
    doc.fillColor(row.prominent ? '#0f172a' : '#475569')
      .text(row.label, left, y, { width: labelWidth });
    doc.font(row.prominent ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(fontSize)
      .fillColor(row.prominent ? '#0f172a' : '#475569')
      .text(row.value, left + labelWidth, y + Math.max(0, (rowHeight - fontSize) / 2), {
        width: width - labelWidth,
        align: 'right',
        lineBreak: false,
      });
    y += rowHeight + (row.prominent ? 6 : 3);
  });

  if (includeMarketPrice && marketPriceDifference(data)) {
    doc.font('Helvetica-Oblique').fontSize(7).fillColor('#64748b')
      .text('Market-price comparison only; this is not accounting profit.', left, y - 1, {
        width,
        align: 'right',
      });
    y += 12;
  }
  return y + 8;
}

function drawBankDetails(
  doc: PDFKit.PDFDocument,
  data: OtherInvoiceDocumentData,
  y: number,
): number {
  if (!hasBankDetails(data)) return y;
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155')
    .text('BANK DETAILS', PAGE_MARGIN, y);
  y += 14;
  const rows: Array<[string, string]> = data.bank.legacyDetails
    ? [
        ['Account details', data.bank.legacyDetails],
        ...(data.bank.branch ? [['Branch', data.bank.branch] as [string, string]] : []),
      ]
    : [
        ['Bank Name', data.bank.bankName],
        ['Account Holder Name', data.bank.accountHolderName],
        ['Account Number', data.bank.accountNumber],
        ['Branch', data.bank.branch],
      ].filter((row): row is [string, string] => Boolean(row[1]));
  for (const [label, value] of rows) {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748b')
      .text(`${label}:`, PAGE_MARGIN, y, { continued: true });
    doc.font('Helvetica').fontSize(7.5).fillColor('#334155')
      .text(` ${value}`, { width: doc.page.width - PAGE_MARGIN * 2 });
    y = doc.y + 3;
  }
  return y + 4;
}

function drawSignatures(
  doc: PDFKit.PDFDocument,
  y: number,
): void {
  const width = doc.page.width - PAGE_MARGIN * 2;
  const gap = 32;
  const half = (width - gap) / 2;
  const top = y + 12;
  doc.moveTo(PAGE_MARGIN, top + 50).lineTo(PAGE_MARGIN + half, top + 50)
    .strokeColor('#94a3b8').lineWidth(0.7).stroke();
  doc.moveTo(PAGE_MARGIN + half + gap, top + 50)
    .lineTo(PAGE_MARGIN + width, top + 50)
    .strokeColor('#94a3b8').lineWidth(0.7).stroke();
  doc.font('Helvetica').fontSize(8).fillColor('#475569')
    .text('Signature', PAGE_MARGIN, top + 56, { width: half, align: 'center' })
    .text('Company Seal', PAGE_MARGIN + half + gap, top + 56, {
      width: half,
      align: 'center',
    });
}

export async function renderOtherInvoicePdf(
  data: OtherInvoiceDocumentData,
  includeMarketPrice: boolean,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: PAGE_MARGIN,
      bottom: PAGE_MARGIN + FOOTER_SPACE,
      left: PAGE_MARGIN,
      right: PAGE_MARGIN,
    },
    bufferPages: true,
    info: {
      Title: `Invoice ${data.invoice.invoiceNumber}`,
      Author: data.invoice.businessName,
      CreationDate: new Date(),
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const completed = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  const width = doc.page.width - PAGE_MARGIN * 2;
  const columns = tableColumns(PAGE_MARGIN, width, includeMarketPrice);
  let y = drawPageHeader(doc, data);
  y = drawTableHeader(doc, y, columns, PAGE_MARGIN, width);

  for (const [index, line] of data.invoice.items.entries()) {
    const nameColumn = columns[1];
    doc.font('Helvetica').fontSize(8.5);
    const nameHeight = doc.heightOfString(line.nameEnSnapshot, {
      width: nameColumn.width - 10,
    });
    const rowHeight = Math.max(26, nameHeight + 12);
    const rowLimit = doc.page.height - PAGE_MARGIN - FOOTER_SPACE - SUMMARY_RESERVE;
    if (y + rowHeight > rowLimit) {
      doc.addPage();
      y = PAGE_MARGIN + 5;
      y = drawTableHeader(doc, y, columns, PAGE_MARGIN, width);
    }

    if (index % 2 === 0) {
      doc.rect(PAGE_MARGIN, y, width, rowHeight).fill('#f8fafc');
    }
    const values: string[] = [
      line.skuSnapshot,
      line.nameEnSnapshot,
      String(line.quantity),
    ];
    if (includeMarketPrice) {
      values.push(line.marketPriceSnapshot === null
        ? '—'
        : money(line.marketPriceSnapshot));
    }
    values.push(money(line.unitSellingPrice), money(line.lineTotal));
    columns.forEach((column, columnIndex) => {
      doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a')
        .text(values[columnIndex], column.x + 5, y + 7, {
          width: column.width - 10,
          align: column.align,
          lineBreak: columnIndex === 1,
          ellipsis: columnIndex !== 1,
        });
    });
    y += rowHeight;
  }

  const bottomLimit = doc.page.height - PAGE_MARGIN - FOOTER_SPACE;
  if (y + SUMMARY_RESERVE > bottomLimit) {
    doc.addPage();
    y = PAGE_MARGIN + 5;
  }
  y = drawTotals(doc, data, includeMarketPrice, y + 12);
  y = drawBankDetails(doc, data, y);
  drawSignatures(doc, y);

  const pages = doc.bufferedPageRange();
  for (let pageIndex = 0; pageIndex < pages.count; pageIndex += 1) {
    doc.switchToPage(pages.start + pageIndex);
    const footerY = doc.page.height - PAGE_MARGIN - 8;
    doc.font('Helvetica').fontSize(7).fillColor('#94a3b8')
      .text(
        `Page ${pageIndex + 1} of ${pages.count}`,
        PAGE_MARGIN,
        footerY,
        { width, align: 'center', lineBreak: false },
      );
  }
  doc.end();
  await completed;
  return Buffer.concat(chunks);
}

export async function buildOtherInvoicePdf(
  invoiceId: string,
  includeMarketPrice = false,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const { getOtherInvoiceDocumentData } = await import('./export-data.js');
  const data = await getOtherInvoiceDocumentData(invoiceId);
  if (!data) return null;

  return {
    buffer: await renderOtherInvoicePdf(data, includeMarketPrice),
    filename: `${safeInvoiceNumber(data.invoice.invoiceNumber)}.pdf`,
  };
}
