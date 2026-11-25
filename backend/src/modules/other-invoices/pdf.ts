import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import {
  decimal,
  hasBankDetails,
  hasDiscount,
  marketPriceDifference,
  type OtherInvoiceDocumentData,
} from './document-data.js';

const PAGE_MARGIN = 38;
const FOOTER_SPACE = 32;
const FONT_NAME = 'InvoiceUnicode';
const BUSINESS_NAME_FONT_SIZE = 21.5;
const BUSINESS_ADDRESS_FONT_SIZE = 11.2;
const CUSTOMER_PRIMARY_FONT_SIZE = 11;
const CUSTOMER_DETAIL_FONT_SIZE = 10.2;
const INVOICE_DETAIL_FONT_SIZE = 10.3;
const ITEM_NAME_FONT_SIZE = 11.2;
const SIGNATURE_LABEL_FONT_SIZE = 12;
const SIGNATURE_TOP_GAP = 18;
const SIGNATURES_HEIGHT = 74;
const FONT_PATH = fileURLToPath(new URL(
  '../../../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf',
  import.meta.url,
));

type Column = {
  key: 'sku' | 'description' | 'quantity' | 'marketPrice' | 'unitPrice' | 'lineTotal';
  label: string;
  x: number;
  width: number;
  align: 'left' | 'center' | 'right';
};

function money(value: unknown): string {
  return `Rs. ${Number(value).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function invoiceDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function safeInvoiceNumber(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '_');
}

function textHeight(
  doc: PDFKit.PDFDocument,
  text: string,
  font: string,
  fontSize: number,
  width: number,
  lineGap = 1,
): number {
  doc.font(font).fontSize(fontSize);
  return Math.max(fontSize + 2, doc.heightOfString(text || ' ', { width, lineGap }));
}

function drawUnicodeText(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  color = '#1e293b',
  align: 'left' | 'right' | 'center' = 'left',
  lineGap = 1,
  noWrap = false,
): number {
  const height = textHeight(doc, text, FONT_NAME, fontSize, width, lineGap);
  doc.font(FONT_NAME).fontSize(fontSize).fillColor(color)
    .text(text, x, y, {
      width,
      lineGap,
      align,
      ...(noWrap ? { lineBreak: false, ellipsis: true } : {}),
    });
  return height;
}

function tableColumns(left: number, width: number, includeMarketPrice: boolean): Column[] {
  const definitions: Array<Omit<Column, 'x' | 'width'> & { width: number }> = includeMarketPrice
    ? [
      { key: 'sku', label: 'SKU', width: 61, align: 'left' },
      { key: 'description', label: 'Item Name', width: 174, align: 'left' },
      { key: 'quantity', label: 'Qty', width: 37, align: 'right' },
      { key: 'marketPrice', label: 'Market price', width: 70, align: 'right' },
      { key: 'unitPrice', label: 'Unit price', width: 80, align: 'right' },
      { key: 'lineTotal', label: 'Line total', width: width - 422, align: 'right' },
    ]
    : [
      { key: 'sku', label: 'SKU', width: 66, align: 'left' },
      { key: 'description', label: 'Item Name', width: 238, align: 'left' },
      { key: 'quantity', label: 'Qty', width: 42, align: 'right' },
      { key: 'unitPrice', label: 'Unit price', width: 82, align: 'right' },
      { key: 'lineTotal', label: 'Line total', width: width - 428, align: 'right' },
    ];

  let x = left;
  return definitions.map(({ width: columnWidth, ...column }) => {
    const result = { ...column, x, width: columnWidth };
    x += columnWidth;
    return result;
  });
}

function drawPageHeader(doc: PDFKit.PDFDocument, data: OtherInvoiceDocumentData): number {
  const { invoice } = data;
  const pageWidth = doc.page.width - PAGE_MARGIN * 2;
  const logoX = PAGE_MARGIN;
  const logoY = 34;
  const logoFitWidth = 110;
  const logoFitHeight = 90;
  const businessX = PAGE_MARGIN + 122;
  const businessWidth = pageWidth - 122 - 145;
  let businessY = 36;
  const logoImage = data.logo
    ? (doc as unknown as {
      openImage: (source: Buffer) => { width: number; height: number };
    }).openImage(data.logo.buffer)
    : null;
  const logoRenderedHeight = logoImage
    ? Math.min(logoFitHeight, logoFitWidth * logoImage.height / logoImage.width)
    : 0;

  if (data.logo) {
    doc.image(data.logo.buffer, logoX, logoY, {
      fit: [logoFitWidth, logoFitHeight],
      align: 'center',
      valign: 'center',
    });
  }

  // Use a real bold face for Latin business names. Keep the embedded Unicode
  // font for names it cannot encode so non-Latin branding remains intact.
  const businessNameUsesBoldFace = /^[\u0020-\u00ff]*$/.test(invoice.businessName);
  const businessNameFont = businessNameUsesBoldFace ? 'Helvetica-Bold' : FONT_NAME;
  const businessNameHeight = textHeight(
    doc,
    invoice.businessName,
    businessNameFont,
    BUSINESS_NAME_FONT_SIZE,
    businessWidth,
  );
  doc.font(businessNameFont).fontSize(BUSINESS_NAME_FONT_SIZE).fillColor('#000000')
    .text(invoice.businessName, businessX, businessY, { width: businessWidth, lineGap: 1 });
  businessY += businessNameHeight + 3;

  const businessLines = [
    { value: invoice.businessAddress, fontSize: BUSINESS_ADDRESS_FONT_SIZE },
    { value: invoice.businessPhone, fontSize: 9.2 },
    { value: invoice.businessEmail, fontSize: 9.2 },
  ].filter((line): line is { value: string; fontSize: number } => Boolean(line.value?.trim()));
  for (const line of businessLines) {
    businessY += drawUnicodeText(
      doc,
      line.value,
      businessX,
      businessY,
      businessWidth,
      line.fontSize,
      '#52627a',
    ) + 2;
  }

  const titleX = PAGE_MARGIN + pageWidth - 140;
  doc.font('Helvetica-Bold').fontSize(19).fillColor('#4f6bed')
    .text('INVOICE', titleX, 37, { width: 140, align: 'right', lineBreak: false });
  if (invoice.status.toLowerCase() === 'void') {
    doc.roundedRect(titleX + 71, 65, 69, 20, 4).fill('#fef2f2');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#b91c1c')
      .text('VOID', titleX + 71, 71, { width: 69, align: 'center', lineBreak: false });
  }

  const headerBottom = Math.max(logoY + logoRenderedHeight, businessY, 100);
  doc.moveTo(PAGE_MARGIN, headerBottom + 9)
    .lineTo(PAGE_MARGIN + pageWidth, headerBottom + 9)
    .strokeColor('#4f6bed').lineWidth(1.5).stroke();

  const panelY = headerBottom + 21;
  const gap = 12;
  const panelWidth = (pageWidth - gap) / 2;
  const rightX = PAGE_MARGIN + panelWidth + gap;
  const innerWidth = panelWidth - 20;
  const customerRows = [
    invoice.customerName || 'Walk-in customer',
    invoice.outletAddress,
    invoice.customerPhone,
  ].filter((value): value is string => Boolean(value?.trim()));
  const invoiceRows = [
    `Invoice number  ${invoice.invoiceNumber}`,
    `Invoice date  ${invoiceDate(invoice.invoiceDate)}`,
    ...(invoice.status.toLowerCase() === 'void' ? ['Status  Void'] : []),
  ];
  const customerHeight = customerRows.reduce(
    (height, line, index) => height
      + textHeight(
        doc,
        line,
        FONT_NAME,
        index === 0 ? CUSTOMER_PRIMARY_FONT_SIZE : CUSTOMER_DETAIL_FONT_SIZE,
        innerWidth,
      ) + 4,
    30,
  );
  const invoiceHeight = invoiceRows.reduce(
    (height, line) => height + textHeight(doc, line, FONT_NAME, INVOICE_DETAIL_FONT_SIZE, innerWidth) + 4,
    30,
  );
  const panelHeight = Math.max(74, customerHeight, invoiceHeight);

  doc.roundedRect(PAGE_MARGIN, panelY, panelWidth, panelHeight, 6)
    .fillAndStroke('#f5f8ff', '#dce3ef');
  doc.roundedRect(rightX, panelY, panelWidth, panelHeight, 6)
    .fillAndStroke('#f5f8ff', '#dce3ef');
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#52627a')
    .text('CUSTOMER / OUTLET', PAGE_MARGIN + 10, panelY + 9, { characterSpacing: 0.5 });
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#52627a')
    .text('INVOICE DETAILS', rightX + 10, panelY + 9, { characterSpacing: 0.5 });

  let rowY = panelY + 25;
  customerRows.forEach((line, index) => {
    rowY += drawUnicodeText(
      doc,
      line,
      PAGE_MARGIN + 10,
      rowY,
      innerWidth,
      index === 0 ? CUSTOMER_PRIMARY_FONT_SIZE : CUSTOMER_DETAIL_FONT_SIZE,
      index === 0 ? '#172b4d' : '#52627a',
    ) + 4;
  });
  rowY = panelY + 25;
  invoiceRows.forEach((line) => {
    rowY += drawUnicodeText(
      doc,
      line,
      rightX + 10,
      rowY,
      innerWidth,
      INVOICE_DETAIL_FONT_SIZE,
      '#334155',
    ) + 4;
  });

  const tableY = panelY + panelHeight + 17;
  doc.moveTo(PAGE_MARGIN, tableY - 7)
    .lineTo(PAGE_MARGIN + pageWidth, tableY - 7)
    .strokeColor('#dce3ef').lineWidth(0.7).stroke();
  return tableY;
}

function drawContinuationHeader(
  doc: PDFKit.PDFDocument,
  invoiceNumber: string,
  columns: Column[],
  left: number,
  width: number,
): number {
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#172b4d')
    .text(`INVOICE ${invoiceNumber} — CONTINUED`, left, PAGE_MARGIN, {
      width,
      lineBreak: false,
      ellipsis: true,
    });
  doc.moveTo(left, PAGE_MARGIN + 17).lineTo(left + width, PAGE_MARGIN + 17)
    .strokeColor('#dce3ef').lineWidth(0.7).stroke();
  return drawTableHeader(doc, PAGE_MARGIN + 25, columns, left, width);
}

function drawTableHeader(
  doc: PDFKit.PDFDocument,
  y: number,
  columns: Column[],
  left: number,
  width: number,
): number {
  const height = 29;
  doc.roundedRect(left, y, width, height, 4).fill('#284b77');
  columns.forEach((column) => {
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff')
      .text(column.label, column.x + 4, y + 9, {
        width: column.width - 8,
        align: column.align,
        lineBreak: false,
        ellipsis: true,
      });
  });
  return y + height;
}

function itemRowHeight(
  doc: PDFKit.PDFDocument,
  line: OtherInvoiceDocumentData['invoice']['items'][number],
  descriptionWidth: number,
): number {
  const englishHeight = textHeight(
    doc,
    line.nameEnSnapshot,
    FONT_NAME,
    ITEM_NAME_FONT_SIZE,
    descriptionWidth - 10,
    1,
  );
  return Math.max(24, englishHeight + 12);
}

function drawItemRow(
  doc: PDFKit.PDFDocument,
  y: number,
  rowHeight: number,
  columns: Column[],
  line: OtherInvoiceDocumentData['invoice']['items'][number],
  index: number,
): void {
  const left = columns[0].x;
  const right = columns[columns.length - 1].x + columns[columns.length - 1].width;
  if (index % 2 === 0) doc.rect(left, y, right - left, rowHeight).fill('#f7f9fd');
  doc.moveTo(left, y + rowHeight).lineTo(right, y + rowHeight)
    .strokeColor('#e6ebf3').lineWidth(0.5).stroke();

  const paddingX = 5;
  const top = y + 6;
  const values: Partial<Record<Column['key'], string>> = {
    sku: line.skuSnapshot,
    quantity: String(line.quantity),
    marketPrice: line.marketPriceSnapshot === null ? '—' : money(line.marketPriceSnapshot),
    unitPrice: money(line.unitSellingPrice),
    lineTotal: money(line.lineTotal),
  };
  for (const column of columns) {
    if (column.key === 'description') continue;
    const value = values[column.key] ?? '';
    const availableWidth = column.width - paddingX * 2;
    let valueFontSize = 9.4;
    doc.font(FONT_NAME);
    while (valueFontSize > 6 && doc.fontSize(valueFontSize).widthOfString(value) > availableWidth) {
      valueFontSize = Math.max(6, valueFontSize - 0.1);
    }
    drawUnicodeText(
      doc,
      value,
      column.x + paddingX,
      top,
      availableWidth,
      valueFontSize,
      column.key === 'lineTotal' ? '#172b4d' : '#334155',
      column.align,
      1,
      true,
    );
  }

  const description = columns.find((column) => column.key === 'description')!;
  const textX = description.x + paddingX;
  const textWidth = description.width - paddingX * 2;
  drawUnicodeText(doc, line.nameEnSnapshot, textX, top, textWidth, ITEM_NAME_FONT_SIZE, '#172b4d');
}

function totalsBlockHeight(
  doc: PDFKit.PDFDocument,
  data: OtherInvoiceDocumentData,
  includeMarketPrice: boolean,
): number {
  const invoice = data.invoice;
  const regularRows = 1
    + Number(hasDiscount(data))
    + Number(decimal(invoice.packingCharge).gt(0))
    + Number(includeMarketPrice && Boolean(marketPriceDifference(data)));
  const disclaimer = includeMarketPrice && marketPriceDifference(data) ? 17 : 0;
  const ordinaryRowsHeight = regularRows * 21;
  const grandTotalHeight = 31;
  return 10 + ordinaryRowsHeight + grandTotalHeight + disclaimer + 8;
}

function drawTotals(
  doc: PDFKit.PDFDocument,
  data: OtherInvoiceDocumentData,
  includeMarketPrice: boolean,
  y: number,
): number {
  const invoice = data.invoice;
  const pageWidth = doc.page.width - PAGE_MARGIN * 2;
  const width = pageWidth * 0.55;
  const left = PAGE_MARGIN + pageWidth - width;
  doc.moveTo(PAGE_MARGIN, y).lineTo(PAGE_MARGIN + pageWidth, y)
    .strokeColor('#dce3ef').lineWidth(0.7).stroke();
  y += 10;
  const rows: Array<{ label: string; value: string; prominent?: boolean }> = [
    { label: 'Subtotal', value: money(invoice.subtotal) },
  ];
  if (hasDiscount(data)) {
    rows.push({
      label: `Discount (${decimal(invoice.discountPercent).toFixed(2)}%)`,
      value: `- ${money(invoice.discountAmount)}`,
    });
  }
  if (decimal(invoice.packingCharge).gt(0)) {
    rows.push({ label: 'Packing charge', value: money(invoice.packingCharge) });
  }
  const marketDifference = includeMarketPrice ? marketPriceDifference(data) : null;
  if (marketDifference) {
    rows.push({ label: 'Market price difference', value: money(marketDifference) });
  }
  rows.push({ label: 'Grand total', value: money(invoice.grandTotal), prominent: true });

  rows.forEach((row) => {
    const height = row.prominent ? 28 : 21;
    if (row.prominent) {
      doc.roundedRect(left, y, width, height, 4).fill('#eaf0ff');
    }
    const color = row.prominent ? '#172b4d' : '#52627a';
    doc.font(row.prominent ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(row.prominent ? 13.5 : row.label === 'Subtotal' ? 10.2 : 9.2).fillColor(color)
      .text(row.label, left + 9, y + (row.prominent ? 7 : 5), {
        width: width * 0.58,
        lineBreak: false,
        ellipsis: true,
      });
    doc.font(row.prominent ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(row.prominent ? 13.5 : row.label === 'Subtotal' ? 10.2 : 9.2).fillColor(color)
      .text(row.value, left + width * 0.58, y + (row.prominent ? 7 : 5), {
        width: width * 0.42 - 9,
        align: 'right',
        lineBreak: false,
      });
    y += height + 3;
  });

  if (marketDifference) {
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#64748b')
      .text('Market-price comparison only; not accounting profit.', left, y, {
        width,
        align: 'right',
        lineBreak: false,
      });
    y += 15;
  }
  return y + 8;
}

function bankFields(data: OtherInvoiceDocumentData): Array<[string, string]> {
  return [
    ['Account number', data.bank.accountNumber],
    ['Account holder', data.bank.accountHolderName],
    ['Bank name', data.bank.bankName],
    ['Bank branch', data.bank.branch],
  ].filter((row): row is [string, string] => Boolean(row[1]?.trim()));
}

function bankLabelWidth(doc: PDFKit.PDFDocument, label: string): number {
  doc.font('Helvetica-Bold').fontSize(9.2);
  return Math.max(76, doc.widthOfString(`${label}:`) + 8);
}

function bankDetailsHeight(doc: PDFKit.PDFDocument, data: OtherInvoiceDocumentData): number {
  if (!hasBankDetails(data)) return 0;
  const pageWidth = doc.page.width - PAGE_MARGIN * 2;
  const rowsHeight = bankFields(data).reduce((height, [label, value]) => {
    const valueWidth = pageWidth - 24 - bankLabelWidth(doc, label);
    return height + Math.max(14, textHeight(doc, value, FONT_NAME, 9.5, valueWidth)) + 3;
  }, 0);
  return 29 + rowsHeight + 8 + 8;
}

function drawBankDetails(doc: PDFKit.PDFDocument, data: OtherInvoiceDocumentData, y: number): number {
  if (!hasBankDetails(data)) return y;
  const pageWidth = doc.page.width - PAGE_MARGIN * 2;
  const fields = bankFields(data);
  const fieldWidths = fields.map(([label]) => bankLabelWidth(doc, label));
  const rowHeights = fields.map(([, value], index) => Math.max(
    14,
    textHeight(doc, value, FONT_NAME, 9.5, pageWidth - 24 - fieldWidths[index]),
  ));
  const cardHeight = 29 + rowHeights.reduce((height, rowHeight) => height + rowHeight + 3, 0) + 8;
  doc.roundedRect(PAGE_MARGIN, y, pageWidth, cardHeight, 5)
    .fillAndStroke('#f8fafc', '#dce3ef');
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#284b77')
    .text('BANK DETAILS', PAGE_MARGIN + 12, y + 8, { characterSpacing: 0.5 });
  doc.moveTo(PAGE_MARGIN + 12, y + 23)
    .lineTo(PAGE_MARGIN + pageWidth - 12, y + 23)
    .strokeColor('#e2e8f0').lineWidth(0.6).stroke();

  let rowY = y + 29;
  fields.forEach(([label, value], index) => {
    const labelX = PAGE_MARGIN + 12;
    const valueX = labelX + fieldWidths[index];
    doc.font('Helvetica-Bold').fontSize(9.2).fillColor('#475569')
      .text(`${label}:`, labelX, rowY, { lineBreak: false });
    drawUnicodeText(
      doc,
      value,
      valueX,
      rowY,
      pageWidth - 24 - fieldWidths[index],
      9.5,
      '#1e293b',
    );
    rowY += rowHeights[index] + 3;
  });
  return y + cardHeight + 8;
}

function drawSignatures(doc: PDFKit.PDFDocument, y: number): void {
  const width = doc.page.width - PAGE_MARGIN * 2;
  const gap = 34;
  const half = (width - gap) / 2;
  const lineY = y + 52;
  doc.moveTo(PAGE_MARGIN, lineY).lineTo(PAGE_MARGIN + half, lineY)
    .strokeColor('#94a3b8').lineWidth(0.7).stroke();
  doc.moveTo(PAGE_MARGIN + half + gap, lineY).lineTo(PAGE_MARGIN + width, lineY)
    .strokeColor('#94a3b8').lineWidth(0.7).stroke();
  doc.font('Helvetica').fontSize(SIGNATURE_LABEL_FONT_SIZE).fillColor('#52627a')
    .text('Signature', PAGE_MARGIN, lineY + 6, { width: half, align: 'center' })
    .text('Company Seal', PAGE_MARGIN + half + gap, lineY + 6, {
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
  doc.registerFont(FONT_NAME, FONT_PATH);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const completed = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  const left = PAGE_MARGIN;
  const width = doc.page.width - PAGE_MARGIN * 2;
  const columns = tableColumns(left, width, includeMarketPrice);
  const bottomLimit = doc.page.height - PAGE_MARGIN - FOOTER_SPACE - 12;
  const requiredTotalsHeight = totalsBlockHeight(doc, data, includeMarketPrice);
  let y = drawPageHeader(doc, data);
  y = drawTableHeader(doc, y, columns, left, width);

  for (const [index, line] of data.invoice.items.entries()) {
    const rowHeight = itemRowHeight(
      doc,
      line,
      columns.find((column) => column.key === 'description')!.width,
    );
    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = drawContinuationHeader(doc, data.invoice.invoiceNumber, columns, left, width);
    }
    drawItemRow(doc, y, rowHeight, columns, line, index);
    y += rowHeight;
  }

  const totalsGap = 10;
  if (y + totalsGap + requiredTotalsHeight > bottomLimit) {
    doc.addPage();
    y = PAGE_MARGIN;
  }

  y = drawTotals(doc, data, includeMarketPrice, y + totalsGap);
  const bankHeight = bankDetailsHeight(doc, data);
  const minimumLowerSectionsHeight = bankHeight + 2 + SIGNATURES_HEIGHT;
  if (y + minimumLowerSectionsHeight > bottomLimit) {
    doc.addPage();
    y = PAGE_MARGIN;
  }
  const signatureGap = y + minimumLowerSectionsHeight + SIGNATURE_TOP_GAP <= bottomLimit
    ? SIGNATURE_TOP_GAP
    : 0;
  y = drawBankDetails(doc, data, y);
  drawSignatures(doc, y + 2 + signatureGap);

  const pages = doc.bufferedPageRange();
  for (let pageIndex = 0; pageIndex < pages.count; pageIndex += 1) {
    doc.switchToPage(pages.start + pageIndex);
    const footerY = doc.page.height - PAGE_MARGIN - FOOTER_SPACE - 10;
    doc.font('Helvetica').fontSize(7.8).fillColor('#8290a5')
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
