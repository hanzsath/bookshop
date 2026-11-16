export interface BillBusinessInfo {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface BillPdfItem {
  sku: string;
  nameEn: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface BillPdfData {
  business: BillBusinessInfo;
  saleNumber: string;
  status: string;
  companyName: string;
  companyCode: string;
  issuedBy: string;
  issuedAt: Date;
  student: {
    studentNumber: string;
    barcode: string | null;
  };
  subtotal: number;
  packingCharge: number;
  grandTotal: number;
  items: BillPdfItem[];
}

export interface BillPdfLayoutReport {
  pageCount: number;
  itemRows: Array<{ itemIndex: number; page: number; top: number; bottom: number }>;
  tableHeaderPages: number[];
  totalsPage: number;
  totalsTop: number;
  totalsBottom: number;
  thankYouPage: number;
  thankYouTop: number;
  footerPages: number[];
  contentBottom: number;
}

const PAGE_MARGINS = { top: 35, bottom: 18, left: 42, right: 42 };
const BODY_FONT_SIZE = 9;
const TABLE_HEADER_HEIGHT = 23;
const ROW_MIN_HEIGHT = 20;
const THANK_YOU_TEXT = 'Thank you for your purchase!';

function money(amount: number): string {
  return `Rs ${amount.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function pageNumber(doc: PDFKit.PDFDocument): number {
  const range = doc.bufferedPageRange();
  return range.start + range.count;
}

function drawSectionHeading(
  doc: PDFKit.PDFDocument,
  title: string,
  x: number,
  y: number,
): number {
  doc
    .font('Helvetica-Bold')
    .fontSize(8)
    .fillColor('#52616D')
    .text(title.toUpperCase(), x, y, { lineBreak: false });
  return y + 14;
}

function drawField(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
): number {
  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#64748B')
    .text(label, x, y, { width, lineBreak: false });

  const text = value || '—';
  doc.font('Helvetica').fontSize(9).fillColor('#1E293B');
  const valueY = y + 10;
  const valueHeight = Math.max(
    11,
    doc.heightOfString(text, { width, lineGap: 1 }),
  );
  doc.text(text, x, valueY, { width, lineGap: 1 });
  return valueY + valueHeight;
}

function drawBusinessHeader(
  doc: PDFKit.PDFDocument,
  business: BillBusinessInfo,
  x: number,
  y: number,
  width: number,
): number {
  const centerText = (
    text: string,
    top: number,
    size: number,
    font: string,
    color: string,
  ) => {
    doc
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(text, x, top, { width, align: 'center', lineGap: 1 });
    return doc.heightOfString(text, { width, lineGap: 1 });
  };

  y += centerText(business.name, y, 19, 'Helvetica-Bold', '#0F172A') + 2;

  if (business.tagline) {
    y += centerText(business.tagline, y, 9, 'Helvetica', '#475569') + 3;
  }

  const contact = [business.address, business.phone, business.email]
    .filter((value): value is string => Boolean(value?.trim()))
    .join('  |  ');

  if (contact) {
    y += centerText(contact, y, 8, 'Helvetica', '#64748B') + 5;
  }

  doc
    .moveTo(x, y + 2)
    .lineTo(x + width, y + 2)
    .strokeColor('#CBD5E1')
    .lineWidth(0.8)
    .stroke();

  return y + 12;
}

function drawFirstPageHeader(doc: PDFKit.PDFDocument, data: BillPdfData): number {
  const pageWidth = doc.page.width;
  const margin = PAGE_MARGINS.left;
  const contentWidth = pageWidth - margin - PAGE_MARGINS.right;
  let y = drawBusinessHeader(doc, data.business, margin, PAGE_MARGINS.top, contentWidth);

  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#0F172A')
    .text('STUDENT SALES INVOICE', margin, y, {
      width: contentWidth,
      align: 'center',
      lineBreak: false,
    });
  y += 20;

  if (data.status === 'void') {
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#B91C1C')
      .text('VOIDED INVOICE', margin, y, {
        width: contentWidth,
        align: 'center',
        lineBreak: false,
      });
    y += 14;
  }

  y = drawSectionHeading(doc, 'Student Details', margin, y + 2);
  const columnGap = 20;
  const halfWidth = (contentWidth - columnGap) / 2;
  const studentLeftBottom = drawField(
    doc,
    'Student Number',
    data.student.studentNumber,
    margin,
    y,
    halfWidth,
  );
  const studentRightBottom = drawField(
    doc,
    'Student Barcode',
    data.student.barcode ?? '—',
    margin + halfWidth + columnGap,
    y,
    halfWidth,
  );
  y = Math.max(studentLeftBottom, studentRightBottom) + 8;

  y = drawSectionHeading(doc, 'Invoice Details', margin, y);
  const invoiceGap = 18;
  const fieldWidth = (contentWidth - invoiceGap) / 2;
  const rows = [
    [
      ['Company Name', data.companyName],
      ['Invoice Number', data.saleNumber],
    ],
    [
      ['Company Code', data.companyCode],
      ['Issued By', data.issuedBy],
    ],
    [
      [
        'Invoice Date',
        data.issuedAt.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
      ],
      ['', ''],
    ],
  ] as const;

  for (const [left, right] of rows) {
    const leftBottom = drawField(doc, left[0], left[1], margin, y, fieldWidth);
    const rightBottom = right[0]
      ? drawField(
          doc,
          right[0],
          right[1],
          margin + fieldWidth + invoiceGap,
          y,
          fieldWidth,
        )
      : y;
    y = Math.max(leftBottom, rightBottom) + 5;
  }

  doc
    .moveTo(margin, y + 1)
    .lineTo(pageWidth - PAGE_MARGINS.right, y + 1)
    .strokeColor('#CBD5E1')
    .lineWidth(0.6)
    .stroke();

  y = drawSectionHeading(doc, 'Items', margin, y + 9);
  return drawItemsTableHeader(doc, y, margin, contentWidth);
}

function drawContinuationHeader(doc: PDFKit.PDFDocument, data: BillPdfData): number {
  const margin = PAGE_MARGINS.left;
  const contentWidth = doc.page.width - margin - PAGE_MARGINS.right;

  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#0F172A')
    .text(data.business.name, margin, PAGE_MARGINS.top, {
      width: contentWidth * 0.58,
      lineBreak: false,
      ellipsis: true,
    });

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#64748B')
    .text(`${data.saleNumber}  ·  CONTINUED`, margin + contentWidth * 0.58, PAGE_MARGINS.top, {
      width: contentWidth * 0.42,
      align: 'right',
      lineBreak: false,
    });

  if (data.status === 'void') {
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#B91C1C')
      .text('VOIDED INVOICE', margin, PAGE_MARGINS.top + 13, {
        width: contentWidth,
        lineBreak: false,
      });
  }

  const dividerY = PAGE_MARGINS.top + (data.status === 'void' ? 28 : 17);
  doc
    .moveTo(margin, dividerY)
    .lineTo(doc.page.width - PAGE_MARGINS.right, dividerY)
    .strokeColor('#CBD5E1')
    .lineWidth(0.6)
    .stroke();

  return drawItemsTableHeader(doc, dividerY + 9, margin, contentWidth);
}

function getTableColumns(contentWidth: number) {
  const widths = {
    number: 28,
    sku: 62,
    item: 181,
    quantity: 44,
    unitPrice: 96,
    total: contentWidth - 28 - 62 - 181 - 44 - 96,
  };
  const x = PAGE_MARGINS.left;

  return [
    { key: 'number', label: 'No.', x, width: widths.number, align: 'left' as const },
    { key: 'sku', label: 'SKU', x: x + widths.number, width: widths.sku, align: 'left' as const },
    { key: 'item', label: 'Item Name', x: x + widths.number + widths.sku, width: widths.item, align: 'left' as const },
    { key: 'quantity', label: 'Quantity', x: x + widths.number + widths.sku + widths.item, width: widths.quantity, align: 'right' as const },
    { key: 'unitPrice', label: 'Unit Price', x: x + widths.number + widths.sku + widths.item + widths.quantity, width: widths.unitPrice, align: 'right' as const },
    { key: 'total', label: 'Total', x: x + widths.number + widths.sku + widths.item + widths.quantity + widths.unitPrice, width: widths.total, align: 'right' as const },
  ];
}

function drawItemsTableHeader(
  doc: PDFKit.PDFDocument,
  y: number,
  margin: number,
  contentWidth: number,
): number {
  doc
    .roundedRect(margin, y, contentWidth, TABLE_HEADER_HEIGHT, 4)
    .fill('#F1F5F9');

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155');
  for (const column of getTableColumns(contentWidth)) {
    doc.text(column.label, column.x + 5, y + 7, {
      width: column.width - 10,
      align: column.align,
      lineBreak: false,
    });
  }

  return y + TABLE_HEADER_HEIGHT;
}

function getItemRowHeight(doc: PDFKit.PDFDocument, item: BillPdfItem, itemWidth: number, skuWidth: number): number {
  doc.font('Helvetica').fontSize(BODY_FONT_SIZE);
  const nameHeight = doc.heightOfString(item.nameEn || '—', {
    width: itemWidth - 10,
    lineGap: 1,
  });
  const skuHeight = doc.heightOfString(item.sku || '—', {
    width: skuWidth - 10,
    lineGap: 1,
  });
  return Math.max(ROW_MIN_HEIGHT, Math.max(nameHeight, skuHeight) + 8);
}

function drawItemRow(
  doc: PDFKit.PDFDocument,
  item: BillPdfItem,
  itemNumber: number,
  y: number,
  rowHeight: number,
  contentWidth: number,
  alternate: boolean,
): number {
  const columns = getTableColumns(contentWidth);
  const [number, sku, itemName, quantity, unitPrice, total] = columns;

  if (alternate) {
    doc.rect(PAGE_MARGINS.left, y, contentWidth, rowHeight).fill('#FAFBFC');
  }

  doc.font('Helvetica').fontSize(BODY_FONT_SIZE).fillColor('#334155');
  const textTop = y + 4.5;
  const numericTop = y + Math.max(4, (rowHeight - 11) / 2);

  doc.text(String(itemNumber), number.x + 5, numericTop, {
    width: number.width - 10,
    lineBreak: false,
  });
  doc.text(item.sku || '—', sku.x + 5, textTop, {
    width: sku.width - 10,
    lineGap: 1,
  });
  doc.text(item.nameEn || '—', itemName.x + 5, textTop, {
    width: itemName.width - 10,
    lineGap: 1,
  });
  doc.text(String(item.quantity), quantity.x + 5, numericTop, {
    width: quantity.width - 10,
    align: 'right',
    lineBreak: false,
  });
  doc.text(money(item.unitPrice), unitPrice.x + 5, numericTop, {
    width: unitPrice.width - 10,
    align: 'right',
    lineBreak: false,
  });
  doc
    .font('Helvetica-Bold')
    .fillColor('#0F172A')
    .text(money(item.lineTotal), total.x + 5, numericTop, {
      width: total.width - 10,
      align: 'right',
      lineBreak: false,
    });

  doc
    .moveTo(PAGE_MARGINS.left, y + rowHeight)
    .lineTo(PAGE_MARGINS.left + contentWidth, y + rowHeight)
    .strokeColor('#E2E8F0')
    .lineWidth(0.45)
    .stroke();

  return y + rowHeight;
}

function drawTotals(
  doc: PDFKit.PDFDocument,
  data: BillPdfData,
  y: number,
  contentWidth: number,
): { top: number; bottom: number } {
  const totalsWidth = 232;
  const totalsX = PAGE_MARGINS.left + contentWidth - totalsWidth;
  const top = y + 9;
  let rowY = top + 5;

  const drawRegularRow = (label: string, value: string) => {
    doc.font('Helvetica').fontSize(9).fillColor('#475569');
    doc.text(label, totalsX, rowY, { width: 110, lineBreak: false });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#1E293B')
      .text(value, totalsX + 104, rowY, {
        width: totalsWidth - 104,
        align: 'right',
        lineBreak: false,
      });
    rowY += 16;
  };

  drawRegularRow('Subtotal', money(data.subtotal));
  if (data.packingCharge > 0) {
    drawRegularRow('Packing charge', money(data.packingCharge));
  }

  doc
    .moveTo(totalsX, rowY + 1)
    .lineTo(totalsX + totalsWidth, rowY + 1)
    .strokeColor('#94A3B8')
    .lineWidth(0.7)
    .stroke();
  rowY += 7;

  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0F172A')
    .text('GRAND TOTAL', totalsX, rowY, {
      width: 110,
      lineBreak: false,
    });
  doc
    .font('Helvetica-Bold')
    .fontSize(12)
    .fillColor('#0F172A')
    .text(money(data.grandTotal), totalsX + 104, rowY - 1, {
      width: totalsWidth - 104,
      align: 'right',
      lineBreak: false,
    });
  rowY += 17;

  return { top, bottom: rowY };
}

function drawFooters(
  doc: PDFKit.PDFDocument,
  businessName: string,
): number[] {
  const range = doc.bufferedPageRange();
  const footerPages: number[] = [];
  const pageHeight = doc.page.height;
  const pageWidth = doc.page.width;
  const left = PAGE_MARGINS.left;
  const right = pageWidth - PAGE_MARGINS.right;

  for (let index = range.start; index < range.start + range.count; index++) {
    doc.switchToPage(index);
    const page = index - range.start + 1;
    const lineY = pageHeight - 37;

    doc
      .moveTo(left, lineY)
      .lineTo(right, lineY)
      .strokeColor('#E2E8F0')
      .lineWidth(0.6)
      .stroke();

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#7B8794')
      .text(businessName, left, lineY + 7, {
        width: (right - left) * 0.65,
        ellipsis: true,
        lineBreak: false,
      });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#7B8794')
      .text(`Page ${page} of ${range.count}`, right - 110, lineY + 7, {
        width: 110,
        align: 'right',
        lineBreak: false,
      });

    footerPages.push(page);
  }

  return footerPages;
}

export function drawStudentSalesInvoice(
  doc: PDFKit.PDFDocument,
  data: BillPdfData,
): BillPdfLayoutReport {
  const margin = PAGE_MARGINS.left;
  const contentWidth = doc.page.width - margin - PAGE_MARGINS.right;
  const footerLineY = doc.page.height - 37;
  const contentBottom = footerLineY - 15;
  let y = drawFirstPageHeader(doc, data);
  const tableHeaderPages = [pageNumber(doc)];
  const itemRows: BillPdfLayoutReport['itemRows'] = [];
  const columns = getTableColumns(contentWidth);
  const itemWidth = columns[2].width;
  const skuWidth = columns[1].width;
  const totalsHeight = data.packingCharge > 0 ? 70 : 54;
  const thankYouHeight = 26;

  const addContinuationPage = () => {
    doc.addPage();
    y = drawContinuationHeader(doc, data);
    tableHeaderPages.push(pageNumber(doc));
  };

  const ensureSpace = (height: number) => {
    if (y + height <= contentBottom) return;
    addContinuationPage();
    if (y + height > contentBottom) {
      throw new Error('Invoice content row exceeds the available page area');
    }
  };

  data.items.forEach((item, index) => {
    const rowHeight = getItemRowHeight(doc, item, itemWidth, skuWidth);
    ensureSpace(rowHeight);
    const top = y;
    y = drawItemRow(
      doc,
      item,
      index + 1,
      y,
      rowHeight,
      contentWidth,
      index % 2 === 1,
    );
    itemRows.push({
      itemIndex: index,
      page: pageNumber(doc),
      top,
      bottom: y,
    });
  });

  ensureSpace(totalsHeight + thankYouHeight);
  const totals = drawTotals(doc, data, y, contentWidth);
  const thankYouTop = totals.bottom + 12;
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#475569')
    .text(THANK_YOU_TEXT, margin, thankYouTop, {
      width: contentWidth,
      align: 'center',
      lineBreak: false,
    });

  const totalsPage = pageNumber(doc);
  const thankYouPage = totalsPage;
  const footerPages = drawFooters(doc, data.business.name);
  const pageCount = doc.bufferedPageRange().count;

  return {
    pageCount,
    itemRows,
    tableHeaderPages,
    totalsPage,
    totalsTop: totals.top,
    totalsBottom: totals.bottom,
    thankYouPage,
    thankYouTop,
    footerPages,
    contentBottom,
  };
}
