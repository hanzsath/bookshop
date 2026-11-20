import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { ITEM_PDF_COLUMNS, type ItemPdfExportOptions } from './export-rules.js';

const FONT_PATH = fileURLToPath(new URL(
  '../../../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf',
  import.meta.url,
));
const FONT = 'ItemsUnicode';
const NAVY = '#284b77';
const MUTED = '#64748b';

export interface ItemPdfRow {
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: number | string;
  marketPrice: number | string | null;
  sellingPrice: number | string;
  quantity: number;
  studentBillingEnabled: boolean;
  isActive: boolean;
}

export interface ItemPdfBusinessInfo {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface ItemPdfLogo {
  buffer: Buffer;
  mimeType: 'image/png' | 'image/jpeg';
}

type ColumnKey = (typeof ITEM_PDF_COLUMNS)[number];
interface Column {
  key: ColumnKey;
  label: string;
  width: number;
  align: 'left' | 'center' | 'right';
}

const definitions: Record<ColumnKey, Omit<Column, 'width'>> = {
  sku: { key: 'sku', label: 'SKU', align: 'left' },
  item: { key: 'item', label: 'Item', align: 'left' },
  cost: { key: 'cost', label: 'Cost (LKR)', align: 'right' },
  market: { key: 'market', label: 'Market (LKR)', align: 'right' },
  selling: { key: 'selling', label: 'Selling (LKR)', align: 'right' },
  availableStock: { key: 'availableStock', label: 'Available stock', align: 'right' },
  studentBilling: { key: 'studentBilling', label: 'Student billing', align: 'center' },
  status: { key: 'status', label: 'Status', align: 'center' },
};

function currency(value: number | string | null): string {
  if (value === null) return '—';
  // The column heading already identifies LKR; omitting a repeated currency
  // prefix keeps large values readable in the narrower portrait columns.
  return Number(value).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatColomboDateTime(date: Date): string {
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function colomboDateFilePart(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function itemPdfDownloadMetadata(date: Date) {
  const filename = `items-inventory-${colomboDateFilePart(date)}.pdf`;
  return {
    filename,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  };
}

function rowValue(key: ColumnKey, row: ItemPdfRow): string {
  switch (key) {
    case 'sku': return row.sku;
    case 'item':
      return row.nameSi && row.nameEn && row.nameSi !== row.nameEn
        ? `${row.nameSi} / ${row.nameEn}`
        : row.nameEn || row.nameSi;
    case 'cost': return currency(row.costPrice);
    case 'market': return currency(row.marketPrice);
    case 'selling': return currency(row.sellingPrice);
    case 'availableStock': return row.quantity.toLocaleString('en-LK');
    case 'studentBilling': return row.studentBillingEnabled ? 'Enabled' : 'Disabled';
    case 'status': return row.isActive ? 'Active' : 'Inactive';
  }
}

export function makeItemPdfColumns(
  selected: readonly ColumnKey[],
  availableWidth: number,
): Column[] {
  const keys = ITEM_PDF_COLUMNS.filter((key) => selected.includes(key));
  const weights: Record<ColumnKey, number> = {
    sku: 0.10,
    item: 0.25,
    cost: 0.11,
    market: 0.11,
    selling: 0.11,
    availableStock: 0.10,
    studentBilling: 0.13,
    status: 0.09,
  };
  const weightTotal = keys.reduce((total, key) => total + weights[key], 0);
  return keys.map((key) => ({
    ...definitions[key],
    width: availableWidth * weights[key] / weightTotal,
  }));
}

function columnText(doc: PDFKit.PDFDocument, column: Column, value: string, fontSize: number) {
  doc.font(FONT).fontSize(fontSize);
  return Math.max(fontSize + 2, doc.heightOfString(value || ' ', {
    width: Math.max(10, column.width - 10),
    lineGap: 1,
  }));
}

function cellFontSize(doc: PDFKit.PDFDocument, column: Column, value: string, baseSize: number): number {
  if (!['cost', 'market', 'selling'].includes(column.key)) return baseSize;
  const availableWidth = Math.max(10, column.width - 10);
  let size = baseSize;
  while (size > 6) {
    doc.font(FONT).fontSize(size);
    if (doc.widthOfString(value) <= availableWidth) break;
    size -= 0.2;
  }
  return Math.max(6, size);
}

export async function renderItemsPdf(input: {
  rows: readonly ItemPdfRow[];
  business: ItemPdfBusinessInfo;
  logo: ItemPdfLogo | null;
  options: ItemPdfExportOptions;
  generatedAt: Date;
}): Promise<Buffer> {
  const landscape = input.options.orientation === 'landscape';
  const margin = landscape ? 30 : 32;
  const footerSpace = 27;
  const doc = new PDFDocument({
    size: 'A4',
    layout: input.options.orientation,
    // Body placement reserves the footer explicitly below. Keep PDFKit's own
    // bottom margin above the footer so footer text cannot trigger auto-pages.
    margins: { top: margin, bottom: margin, left: margin, right: margin },
    bufferPages: true,
  });
  doc.registerFont(FONT, FONT_PATH);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const completed = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  const pageWidth = doc.page.width - margin * 2;
  const columns = makeItemPdfColumns(input.options.columns, pageWidth);
  const fontSize = landscape ? 8 : 7.2;
  const skuCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  let y = margin;

  if (input.options.includeCompanyHeader) {
    if (input.logo) {
      doc.image(input.logo.buffer, margin, y, { fit: [58, 48], align: 'center', valign: 'center' });
    }
    const textX = margin + (input.logo ? 70 : 0);
    const textWidth = pageWidth - (input.logo ? 70 : 0);
    let businessY = y + 1;
    doc.font(FONT).fontSize(16).fillColor('#000000')
      .text(input.business.name, textX, businessY, { width: textWidth, lineBreak: false, ellipsis: true });
    businessY += 20;
    const details = [input.business.tagline, input.business.address, input.business.phone, input.business.email]
      .filter((line): line is string => Boolean(line?.trim()));
    for (const line of details) {
      doc.font(FONT).fontSize(7.5).fillColor(MUTED)
        .text(line, textX, businessY, { width: textWidth, lineBreak: false, ellipsis: true });
      businessY += 10;
    }
    y = Math.max(y + 51, businessY + 3);
    doc.moveTo(margin, y).lineTo(doc.page.width - margin, y).strokeColor('#dce3ef').lineWidth(0.8).stroke();
    y += 13;
  }

  doc.font('Helvetica-Bold').fontSize(13).fillColor('#172b4d')
    .text('ITEM INVENTORY & PRICE LIST', margin, y, { width: pageWidth });
  y += 20;
  if (input.options.includeGeneratedAt) {
    doc.font(FONT).fontSize(7.5).fillColor(MUTED)
      .text(`Generated: ${formatColomboDateTime(input.generatedAt)}`, margin, y, { width: pageWidth });
    y += 14;
  } else {
    y += 4;
  }

  const drawTableHeader = () => {
    const height = 29;
    doc.roundedRect(margin, y, pageWidth, height, 4).fill(NAVY);
    let x = margin;
    for (const column of columns) {
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#ffffff')
        .text(column.label, x + 4, y + 6, {
          width: column.width - 8,
          height: height - 10,
          align: column.align,
          lineGap: 1,
        });
      x += column.width;
    }
    y += height;
  };
  drawTableHeader();

  const contentBottom = () => doc.page.height - margin - footerSpace;
  const startContinuationPage = () => {
    doc.addPage();
    y = margin;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#172b4d')
      .text('ITEM INVENTORY & PRICE LIST', margin, y, { width: pageWidth });
    y += 17;
    drawTableHeader();
  };

  if (input.rows.length === 0) {
    doc.font(FONT).fontSize(9).fillColor(MUTED)
      .text('No items match the selected export options.', margin + 2, y + 10, { width: pageWidth - 4 });
    y += 33;
  }

  [...input.rows]
    .sort((left, right) => skuCollator.compare(left.sku, right.sku)
      || left.nameEn.localeCompare(right.nameEn))
    .forEach((row, index) => {
      const values = columns.map((column) => rowValue(column.key, row));
      const heights = columns.map((column, columnIndex) =>
        columnText(doc, column, values[columnIndex], fontSize));
      const rowHeight = Math.max(22, ...heights) + 10;
      if (y + rowHeight > contentBottom()) startContinuationPage();

      const rowTop = y;
      if (index % 2 === 0) doc.rect(margin, rowTop, pageWidth, rowHeight).fill('#f5f8fc');
      doc.rect(margin, rowTop, pageWidth, rowHeight).strokeColor('#e2e8f0').lineWidth(0.45).stroke();
      let x = margin;
      columns.forEach((column, columnIndex) => {
        if (columnIndex > 0) {
          doc.moveTo(x, rowTop).lineTo(x, rowTop + rowHeight).strokeColor('#e2e8f0').lineWidth(0.35).stroke();
        }
        const value = values[columnIndex];
        doc.font(FONT).fontSize(cellFontSize(doc, column, value, fontSize)).fillColor('#1e293b')
          .text(value, x + 5, rowTop + 5, {
            width: column.width - 10,
            height: rowHeight - 8,
            align: column.align,
            lineGap: 1,
          });
        x += column.width;
      });
      y += rowHeight;
    });

  const range = doc.bufferedPageRange();
  for (let page = range.start; page < range.start + range.count; page += 1) {
    doc.switchToPage(page);
    doc.font('Helvetica').fontSize(7).fillColor('#64748b')
      .text(`Bookshop Management System | Page ${page - range.start + 1} of ${range.count}`,
        margin, doc.page.height - margin - 16, { width: pageWidth, align: 'center', lineBreak: false });
  }

  doc.end();
  await completed;
  return Buffer.concat(chunks);
}
