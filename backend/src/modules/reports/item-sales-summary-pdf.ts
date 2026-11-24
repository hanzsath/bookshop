import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { ItemSalesSummary } from './item-sales-summary-service.js';
import type { ItemSummaryBusiness } from './item-sales-summary-excel.js';

const FONT_PATH = fileURLToPath(new URL('../../../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf', import.meta.url));
const FONT = 'SummaryUnicode';
const MARGIN = 28;
const FOOTER = 24;
const COMPANY_COLUMNS_PER_PAGE = 5;
const MAX_PDF_PAGES = 500;
export interface ItemSummaryLogo { buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' }
export interface ItemSummaryPdfBusiness extends ItemSummaryBusiness { tagline?: string | null }

function itemName(item: ItemSalesSummary['items'][number]): string { return item.nameEn || 'Unnamed item'; }
function safeDate(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}

export async function renderItemSalesSummaryPdf(data: ItemSalesSummary, business: ItemSummaryPdfBusiness, logo: ItemSummaryLogo | null, generatedAt = new Date(data.generatedAt)): Promise<Buffer> {
  const pageGroups = Math.max(1, Math.ceil(data.companies.length / COMPANY_COLUMNS_PER_PAGE));
  const estimatedHeight = data.items.reduce((total, item) => total + Math.max(19, 7 + Math.ceil(itemName(item).length / 35) * 9), 0);
  const estimatedPages = pageGroups * Math.max(1, Math.ceil(estimatedHeight / 360));
  if (estimatedPages > MAX_PDF_PAGES) throw Object.assign(new Error(`This report exceeds the ${MAX_PDF_PAGES}-page PDF limit. Narrow the item search or date range.`), { status: 413 });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN }, bufferPages: true, info: { Title: 'Item Sales Summary', Author: business.name, CreationDate: generatedAt } });
  doc.registerFont(FONT, FONT_PATH);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const tableWidth = pageWidth - MARGIN * 2;
  const skuWidth = 42;
  const itemWidth = Math.min(205, tableWidth * .34);
  const totalWidth = 58;
  const groups: Array<typeof data.companies> = [];
  for (let index = 0; index < data.companies.length; index += COMPANY_COLUMNS_PER_PAGE) groups.push(data.companies.slice(index, index + COMPANY_COLUMNS_PER_PAGE));
  if (!groups.length) groups.push([]);
  let globalPage = 0;

  const drawReportHeader = (companyGroup: number, group: typeof data.companies): number => {
    let y = 24;
    if (logo) {
      try { doc.image(logo.buffer, MARGIN, y, { fit: [48, 38] }); } catch { /* Use the text-only brand fallback. */ }
    }
    const textX = logo ? MARGIN + 58 : MARGIN;
    const textWidth = tableWidth - (textX - MARGIN);
    doc.font(FONT).fontSize(14).fillColor('#172B4D').text(business.name, textX, y, { width: textWidth });
    y += 20;
    const contact = [business.tagline, business.address, business.phone, business.email].filter(Boolean).join(' · ');
    if (contact) { doc.font(FONT).fontSize(7).fillColor('#64748B').text(contact, textX, y, { width: textWidth }); y += 12; }
    y = Math.max(y + 5, 66);
    doc.moveTo(MARGIN, y).lineTo(pageWidth - MARGIN, y).strokeColor('#CBD5E1').lineWidth(.7).stroke();
    y += 9;
    doc.font(FONT).fontSize(11).fillColor('#172B4D').text('ITEM SALES SUMMARY', MARGIN, y);
    doc.font(FONT).fontSize(7.5).fillColor('#64748B').text(`Period: ${data.period.label}${data.period.from ? ` · ${data.period.from} to ${data.period.to}` : ''} (Asia/Colombo)`, MARGIN, y + 15, { width: tableWidth * .62 });
    doc.text(`Generated: ${new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(generatedAt)} · Current data`, MARGIN, y + 27, { width: tableWidth * .62 });
    const first = companyGroup * COMPANY_COLUMNS_PER_PAGE + 1;
    const last = Math.min(first + group.length - 1, data.companies.length);
    doc.text(group.length ? `Companies ${first}–${last} of ${data.companies.length} · overall total on final group` : 'No company columns match the report.', MARGIN + tableWidth * .65, y + 15, { width: tableWidth * .35, align: 'right' });
    return y + 47;
  };

  for (const [groupIndex, group] of groups.entries()) {
    if (groupIndex > 0) {
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } });
    }
    const companyWidth = group.length ? (tableWidth - skuWidth - itemWidth - totalWidth) / group.length : 0;
    const headers = [
      { label: 'SKU', x: MARGIN, width: skuWidth, align: 'left' as const },
      { label: 'Item Name', x: MARGIN + skuWidth, width: itemWidth, align: 'left' as const },
      ...group.map((company, index) => ({ label: company.name, x: MARGIN + skuWidth + itemWidth + index * companyWidth, width: companyWidth, align: 'center' as const })),
      { label: 'All-company total', x: MARGIN + tableWidth - totalWidth, width: totalWidth, align: 'right' as const },
    ];
    let y = drawReportHeader(groupIndex, group);
    const drawTableHead = () => {
      doc.font(FONT).fontSize(7);
      const height = Math.max(25, ...headers.map((header) => doc.heightOfString(header.label, { width: header.width - 7 }) + 8));
      doc.rect(MARGIN, y, tableWidth, height).fillColor('#26466D').fill();
      headers.forEach((header) => doc.font(FONT).fontSize(7).fillColor('#FFFFFF').text(header.label, header.x + 3, y + 4, { width: header.width - 6, height: height - 7, align: header.align, lineGap: .4 }));
      y += height;
    };
    drawTableHead();
    const itemTotals = group.map(() => 0);
    let rowsOnPage = 0;
    const addPage = () => {
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } });
      y = drawReportHeader(groupIndex, group);
      drawTableHead();
      rowsOnPage = 0;
    };
    for (const [itemIndex, item] of data.items.entries()) {
      const name = itemName(item);
      doc.font(FONT).fontSize(7.5);
      const nameHeight = doc.heightOfString(name, { width: itemWidth - 8, lineGap: .5 });
      const rowHeight = Math.max(19, nameHeight + 7);
      const needsTotals = itemIndex === data.items.length - 1;
      if (y + rowHeight + (needsTotals ? 25 : 0) > pageHeight - MARGIN - FOOTER) addPage();
      if (itemIndex % 2) doc.rect(MARGIN, y, tableWidth, rowHeight).fillColor('#F3F6FA').fill();
      doc.rect(MARGIN, y, tableWidth, rowHeight).lineWidth(.25).strokeColor('#E7ECF2').stroke();
      doc.font(FONT).fontSize(7.5).fillColor('#334155').text(item.sku || '—', MARGIN + 4, y + 5, { width: skuWidth - 8, lineBreak: false });
      doc.font(FONT).fontSize(7.5).fillColor('#334155').text(name, MARGIN + skuWidth + 4, y + 4, { width: itemWidth - 8, height: rowHeight - 6, lineGap: .5 });
      group.forEach((company, index) => {
        const quantity = item.quantities[company.id] ?? 0;
        itemTotals[index] += quantity;
        const x = MARGIN + skuWidth + itemWidth + index * companyWidth;
        doc.font(FONT).fontSize(7.5).fillColor(quantity ? '#334155' : '#94A3B8').text(quantity ? quantity.toLocaleString('en-LK') : '—', x + 3, y + 5, { width: companyWidth - 7, align: 'right', lineBreak: false });
      });
      doc.font(FONT).fontSize(7.5).fillColor('#17643D').text(item.total.toLocaleString('en-LK'), MARGIN + tableWidth - totalWidth + 3, y + 5, { width: totalWidth - 7, align: 'right', lineBreak: false });
      y += rowHeight;
      rowsOnPage += 1;
      if (y + 20 > pageHeight - MARGIN - FOOTER && itemIndex < data.items.length - 1) addPage();
    }
    if (!data.items.length) doc.font(FONT).fontSize(8).fillColor('#64748B').text('No items match the selected report filters.', MARGIN + 4, y + 8);
    if (y + 23 > pageHeight - MARGIN - FOOTER) addPage();
    doc.rect(MARGIN, y, tableWidth, 23).fillColor('#DCE6F2').fill();
    doc.font(FONT).fontSize(8).fillColor('#172B4D').text('TOTAL', MARGIN + skuWidth + 4, y + 6, { width: itemWidth - 8 });
    group.forEach((company, index) => {
      const x = MARGIN + skuWidth + itemWidth + index * companyWidth;
      doc.font(FONT).fontSize(8).fillColor('#172B4D').text(company.quantity.toLocaleString('en-LK'), x + 3, y + 6, { width: companyWidth - 7, align: 'right', lineBreak: false });
    });
    if (groupIndex === groups.length - 1) {
      doc.font(FONT).fontSize(8).fillColor('#172B4D').text(data.totals.grandTotal.toLocaleString('en-LK'), MARGIN + tableWidth - totalWidth + 3, y + 6, { width: totalWidth - 7, align: 'right', lineBreak: false });
    }
  }
  const pages = doc.bufferedPageRange();
  if (pages.count > MAX_PDF_PAGES) throw Object.assign(new Error(`This report exceeds the ${MAX_PDF_PAGES}-page PDF limit. Narrow the item search or date range.`), { status: 413 });
  globalPage = pages.count;
  const pageCountBeforeFooters = pages.count;
  for (let index = 0; index < pages.count; index += 1) {
    doc.switchToPage(pages.start + index);
    doc.font(FONT).fontSize(7).fillColor('#64748B').text(`Bookshop Management System · Page ${index + 1} of ${globalPage}`, MARGIN, pageHeight - MARGIN - FOOTER + 4, { width: tableWidth, align: 'center', lineBreak: false });
  }
  if (doc.bufferedPageRange().count !== pageCountBeforeFooters) {
    throw new Error('PDF footer rendering unexpectedly changed the report page count.');
  }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}

export function itemSummaryFilename(extension: 'xlsx' | 'pdf', now = new Date()): string {
  return `Item_Sales_Summary_${safeDate(now)}.${extension}`;
}
