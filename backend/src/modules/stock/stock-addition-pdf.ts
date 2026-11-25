import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import type { StockAdditionReportRow } from './stock-addition-report.js';

const FONT_PATH = fileURLToPath(new URL('../../../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf', import.meta.url));
const FONT = 'StockAdditionUnicode';
const MARGIN = 30;
const FOOTER_SPACE = 26;
const MAX_PAGES = 500;

export interface StockAdditionBusiness {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}
export interface StockAdditionLogo { buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' }

export function formatStockAdditionDateTime(value: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(value).replace(/\b(am|pm)\b/i, (period) => period.toUpperCase());
}

export function stockAdditionFilename(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `Stock_Addition_Report_${fields.year}-${fields.month}-${fields.day}.pdf`;
}

function addedBy(row: StockAdditionReportRow): string {
  if (row.creator?.displayName.trim()) return row.creator.displayName.trim();
  if (row.creator?.username.trim()) return row.creator.username.trim();
  return row.createdBy ? 'Unknown user' : 'System';
}

export async function renderStockAdditionPdf(
  rows: readonly StockAdditionReportRow[],
  business: StockAdditionBusiness,
  logo: StockAdditionLogo | null,
  generatedAt = new Date(),
): Promise<Buffer> {
  if (rows.length > 20_000) throw Object.assign(new Error('This report exceeds the supported 20,000 stock additions.'), { status: 413 });
  const doc = new PDFDocument({
    size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true, info: { Title: 'Stock Addition Report', Author: business.name, CreationDate: generatedAt },
  });
  doc.registerFont(FONT, FONT_PATH);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const tableWidth = pageWidth - MARGIN * 2;
  const widths = [54, 300, 82, 148, tableWidth - 54 - 300 - 82 - 148];
  const headers = ['SKU', 'Item Name', 'Qty Added', 'Date & Time', 'Added By'];
  let y = 0;
  let previousItemId: string | null = null;
  let skuGroupIndex = -1;
  let quantityTotal = 0;

  const drawTableHeader = () => {
    const h = 25;
    doc.rect(MARGIN, y, tableWidth, h).fillColor('#26466D').fill();
    let x = MARGIN;
    headers.forEach((header, index) => {
      doc.font(FONT).fontSize(8).fillColor('#FFFFFF').text(header, x + 5, y + 8, {
        width: widths[index] - 10, lineBreak: false, align: index === 2 ? 'right' : 'left',
      });
      x += widths[index];
    });
    y += h;
  };

  const drawFirstPageHeader = () => {
    let top = MARGIN;
    if (logo) {
      try { doc.image(logo.buffer, MARGIN, top, { fit: [58, 42] }); } catch { /* Text branding remains available if the stored image is unreadable. */ }
    }
    const textX = logo ? MARGIN + 68 : MARGIN;
    const textWidth = tableWidth - (textX - MARGIN);
    doc.font(FONT).fontSize(15).fillColor('#172B4D').text(business.name, textX, top + 1, { width: textWidth });
    const contact = [business.tagline, business.address, business.phone, business.email].filter(Boolean).join(' · ');
    if (contact) doc.font(FONT).fontSize(7).fillColor('#64748B').text(contact, textX, top + 22, { width: textWidth, lineBreak: false });
    top = Math.max(top + 49, 80);
    doc.moveTo(MARGIN, top).lineTo(pageWidth - MARGIN, top).lineWidth(.6).strokeColor('#CBD5E1').stroke();
    top += 10;
    doc.font(FONT).fontSize(12).fillColor('#172B4D').text('STOCK ADDITION REPORT', MARGIN, top, { lineBreak: false });
    doc.font(FONT).fontSize(8).fillColor('#64748B').text('Period: All Time · Item scope: All inventory items', MARGIN, top + 19, { lineBreak: false });
    doc.text(`Generated: ${formatStockAdditionDateTime(generatedAt)} · Asia/Colombo`, MARGIN, top + 31, { lineBreak: false });
    y = top + 49;
    drawTableHeader();
  };

  const startContinuationPage = () => {
    doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } });
    y = MARGIN;
    drawTableHeader();
  };

  drawFirstPageHeader();
  for (const row of rows) {
    const itemId = row.item.id;
    if (itemId !== previousItemId) {
      skuGroupIndex += 1;
      previousItemId = itemId;
    }
    const values = [row.item.sku || '—', row.item.nameEn?.trim() || 'Unnamed item', row.quantityDelta.toLocaleString('en-LK'), formatStockAdditionDateTime(row.createdAt), addedBy(row)];
    doc.font(FONT).fontSize(8);
    const rowHeight = Math.max(24,
      doc.heightOfString(values[1], { width: widths[1] - 12 }) + 10,
      doc.heightOfString(values[4], { width: widths[4] - 12 }) + 10,
    );
    if (y + rowHeight + FOOTER_SPACE > pageHeight - MARGIN) startContinuationPage();
    if (skuGroupIndex % 2 === 1) doc.rect(MARGIN, y, tableWidth, rowHeight).fillColor('#F3F6FA').fill();
    doc.rect(MARGIN, y, tableWidth, rowHeight).lineWidth(.3).strokeColor('#E2E8F0').stroke();
    let x = MARGIN;
    values.forEach((value, index) => {
      doc.font(FONT).fontSize(8).fillColor('#334155').text(value, x + 5, y + 6, {
        width: widths[index] - 10,
        height: rowHeight - 8,
        lineBreak: index === 1 || index === 4,
        align: index === 2 ? 'right' : 'left',
      });
      x += widths[index];
    });
    y += rowHeight;
    quantityTotal += row.quantityDelta;
  }

  if (!rows.length) {
    doc.font(FONT).fontSize(8).fillColor('#64748B').text('No qualifying stock additions were found.', MARGIN + 5, y + 9, { lineBreak: false });
    y += 27;
  }

  const totalHeight = 27;
  if (y + totalHeight + FOOTER_SPACE > pageHeight - MARGIN) startContinuationPage();
  doc.rect(MARGIN, y, tableWidth, totalHeight).fillColor('#DCE6F2').fill();
  doc.rect(MARGIN, y, tableWidth, totalHeight).lineWidth(.4).strokeColor('#CBD5E1').stroke();
  doc.font(FONT).fontSize(9).fillColor('#172B4D').text('TOTAL', MARGIN + widths[0] + 5, y + 8, { width: widths[1] - 10, lineBreak: false });
  doc.font(FONT).fontSize(9).fillColor('#172B4D').text(quantityTotal.toLocaleString('en-LK'), MARGIN + widths[0] + widths[1] + 5, y + 8, { width: widths[2] - 10, align: 'right', lineBreak: false });
  const pages = doc.bufferedPageRange();
  if (pages.count > MAX_PAGES) throw Object.assign(new Error(`This report exceeds the ${MAX_PAGES}-page PDF limit.`), { status: 413 });
  const countBeforeFooters = pages.count;
  for (let index = 0; index < pages.count; index += 1) {
    doc.switchToPage(pages.start + index);
    doc.font(FONT).fontSize(7).fillColor('#64748B').text(
      `Bookshop Management System · Page ${index + 1} of ${pages.count}`,
      MARGIN, pageHeight - MARGIN - 18, { width: tableWidth, align: 'center', lineBreak: false },
    );
  }
  if (doc.bufferedPageRange().count !== countBeforeFooters) throw new Error('PDF footer rendering unexpectedly changed the report page count.');
  doc.end();
  await done;
  return Buffer.concat(chunks);
}
