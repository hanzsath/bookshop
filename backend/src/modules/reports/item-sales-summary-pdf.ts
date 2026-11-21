import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { ItemSalesSummary } from './item-sales-summary-service.js';
import type { ItemSummaryBusiness } from './item-sales-summary-excel.js';

const FONT_PATH = fileURLToPath(new URL('../../../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf', import.meta.url));
const FONT = 'SummaryUnicode';
const MARGIN = 30;
const FOOTER = 26;
const ITEM_COLUMNS_PER_PAGE = 5;
const MAX_PDF_PAGES = 500;

export interface ItemSummaryLogo { buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' }
export interface ItemSummaryPdfBusiness extends ItemSummaryBusiness { tagline?: string | null }

function itemLabel(item: ItemSalesSummary['items'][number]): string {
  const name = item.nameSi && item.nameEn && item.nameSi !== item.nameEn
    ? `${item.nameSi} / ${item.nameEn}`
    : item.nameEn || item.nameSi;
  return `${name} · ${item.sku}`;
}

function safeDate(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}

export async function renderItemSalesSummaryPdf(
  data: ItemSalesSummary,
  business: ItemSummaryPdfBusiness,
  logo: ItemSummaryLogo | null,
  generatedAt = new Date(data.generatedAt),
): Promise<Buffer> {
  const estimatedPages = Math.max(1, Math.ceil(data.rows.length / 8) * Math.max(1, Math.ceil(data.items.length / ITEM_COLUMNS_PER_PAGE)));
  if (estimatedPages > MAX_PDF_PAGES) {
    throw Object.assign(new Error(`This matrix is estimated to exceed the ${MAX_PDF_PAGES}-page PDF limit. Narrow the search or date range, or export the complete matrix to Excel.`), { status: 413 });
  }
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN }, bufferPages: true, info: { Title: 'Item Sales Summary', Author: business.name, CreationDate: generatedAt } });
  doc.registerFont(FONT, FONT_PATH);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const tableWidth = pageWidth - MARGIN * 2;
  const companyWidth = 170;
  const totalWidth = 72;
  const itemWidth = (tableWidth - companyWidth - totalWidth) / ITEM_COLUMNS_PER_PAGE;
  const itemGroups: Array<typeof data.items> = [];
  for (let index = 0; index < data.items.length; index += ITEM_COLUMNS_PER_PAGE) {
    itemGroups.push(data.items.slice(index, index + ITEM_COLUMNS_PER_PAGE));
  }
  if (!itemGroups.length) itemGroups.push([]);

  const drawPageHeader = (groupIndex: number, group: typeof data.items): number => {
    let y = 28;
    if (logo) {
      try { doc.image(logo.buffer, MARGIN, y, { fit: [52, 42] }); } catch { /* Bad/missing image falls back to text branding. */ }
    }
    const businessX = logo ? MARGIN + 62 : MARGIN;
    const businessWidth = tableWidth - (businessX - MARGIN);
    const contacts = [business.tagline, business.address, business.phone, business.email].filter(Boolean).join(' · ');
    doc.font(FONT).fontSize(15).fillColor('#111827');
    const businessHeight = doc.heightOfString(business.name, { width: businessWidth });
    doc.text(business.name, businessX, y, { width: businessWidth });
    const contactY = y + businessHeight + 2;
    let afterHeader = contactY;
    if (contacts) {
      doc.font(FONT).fontSize(7.5).fillColor('#64748B');
      const contactHeight = doc.heightOfString(contacts, { width: businessWidth });
      doc.text(contacts, businessX, contactY, { width: businessWidth });
      afterHeader += contactHeight;
    }
    y = Math.max(y + 52, afterHeader + 4);
    doc.moveTo(MARGIN, y).lineTo(pageWidth - MARGIN, y).strokeColor('#CBD5E1').lineWidth(0.7).stroke();
    y += 11;
    doc.font(FONT).fontSize(12).fillColor('#172B4D').text('Item Sales Summary', MARGIN, y);
    doc.font(FONT).fontSize(8).fillColor('#64748B').text(`Period: ${data.period.label}${data.period.from ? ` · ${data.period.from} to ${data.period.to}` : ''} (Asia/Colombo)`, MARGIN, y + 17, { width: tableWidth * 0.62 });
    doc.text(`Generated: ${new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(generatedAt)}`, MARGIN, y + 29, { width: tableWidth * 0.62 });
    doc.font(FONT).fontSize(8).fillColor('#172B4D').text(`Overall grand total: ${data.totals.grandTotal.toLocaleString('en-LK')}`, MARGIN + tableWidth * 0.64, y + 17, { width: tableWidth * 0.36, align: 'right' });
    const first = groupIndex * ITEM_COLUMNS_PER_PAGE + 1;
    const last = Math.min(first + group.length - 1, data.items.length);
    doc.font(FONT).fontSize(7.5).fillColor('#64748B').text(
      data.items.length ? `Item columns ${first}–${last} of ${data.items.length}; group totals below cover only these columns.` : 'No item columns match the report.',
      MARGIN, y + 41, { width: tableWidth },
    );
    return y + 62;
  };

  for (const [groupIndex, group] of itemGroups.entries()) {
    let y = drawPageHeader(groupIndex, group);
    const headers = [
      { label: 'Company', x: MARGIN, width: companyWidth, align: 'left' as const },
      ...group.map((item, index) => ({ label: itemLabel(item), x: MARGIN + companyWidth + index * itemWidth, width: itemWidth, align: 'center' as const })),
      { label: 'Group total', x: MARGIN + companyWidth + group.length * itemWidth, width: totalWidth, align: 'right' as const },
    ];
    doc.font(FONT).fontSize(7);
    const headerHeight = Math.max(36, ...headers.map((column) => doc.heightOfString(column.label || ' ', { width: column.width - 8, lineGap: 0.5 }) + 8));
    const drawTableHeader = () => {
      doc.rect(MARGIN, y, tableWidth, headerHeight).fillColor('#284B77').fill();
      headers.forEach((column) => doc.font(FONT).fontSize(7).fillColor('#FFFFFF').text(column.label, column.x + 4, y + 4, { width: column.width - 8, height: headerHeight - 8, align: column.align, lineGap: 0.5 }));
      y += headerHeight;
    };
    drawTableHeader();
    const bodyBottom = pageHeight - MARGIN - FOOTER;
    let groupTotal = 0;
    const groupItemTotals = group.map(() => 0);
    for (const [rowIndex, row] of data.rows.entries()) {
      const label = `${row.companyName} (${row.companyCode})`;
      doc.font(FONT).fontSize(7.5);
      const companyHeight = doc.heightOfString(label, { width: companyWidth - 12, lineGap: 0.5 });
      const rowHeight = Math.max(21, companyHeight + 8);
      if (y + rowHeight + 22 > bodyBottom) {
        doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } });
        y = drawPageHeader(groupIndex, group);
        drawTableHeader();
      }
      if (rowIndex % 2 === 1) doc.rect(MARGIN, y, tableWidth, rowHeight).fillColor('#F8FAFC').fill();
      doc.rect(MARGIN, y, tableWidth, rowHeight).lineWidth(0.25).strokeColor('#E2E8F0').stroke();
      doc.font(FONT).fontSize(7.5).fillColor('#1E293B').text(label, MARGIN + 5, y + 4, { width: companyWidth - 10, height: rowHeight - 6, lineGap: 0.5 });
      let rowGroupTotal = 0;
      group.forEach((item, index) => {
        const quantity = row.quantities[item.id] ?? 0;
        rowGroupTotal += quantity;
        groupItemTotals[index] += quantity;
        const x = MARGIN + companyWidth + index * itemWidth;
        doc.font(FONT).fontSize(8).fillColor('#1E293B').text(quantity.toLocaleString('en-LK'), x + 3, y + 6, { width: itemWidth - 8, align: 'right', lineBreak: false });
      });
      groupTotal += rowGroupTotal;
      doc.font(FONT).fontSize(8).fillColor('#172B4D').text(rowGroupTotal.toLocaleString('en-LK'), MARGIN + companyWidth + group.length * itemWidth + 3, y + 6, { width: totalWidth - 8, align: 'right', lineBreak: false });
      y += rowHeight;
    }
    const totalHeight = 23;
    if (y + totalHeight > bodyBottom) {
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } });
      y = drawPageHeader(groupIndex, group);
      drawTableHeader();
    }
    doc.rect(MARGIN, y, tableWidth, totalHeight).fillColor('#E8EEF6').fill();
    doc.font(FONT).fontSize(8).fillColor('#172B4D').text('Group total', MARGIN + 5, y + 6, { width: companyWidth - 10 });
    group.forEach((_, index) => {
      const x = MARGIN + companyWidth + index * itemWidth;
      doc.font(FONT).fontSize(8).fillColor('#172B4D').text(groupItemTotals[index].toLocaleString('en-LK'), x + 3, y + 6, { width: itemWidth - 8, align: 'right', lineBreak: false });
    });
    doc.font(FONT).fontSize(8).fillColor('#172B4D').text(groupTotal.toLocaleString('en-LK'), MARGIN + companyWidth + group.length * itemWidth + 3, y + 6, { width: totalWidth - 8, align: 'right', lineBreak: false });
  }

  const pages = doc.bufferedPageRange();
  for (let index = 0; index < pages.count; index += 1) {
    doc.switchToPage(pages.start + index);
    doc.font(FONT).fontSize(7).fillColor('#64748B').text(
      `Bookshop Management System · Page ${index + 1} of ${pages.count}`,
      MARGIN, pageHeight - MARGIN - 10, { width: tableWidth, align: 'center', lineBreak: false },
    );
  }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}

export function itemSummaryFilename(extension: 'xlsx' | 'pdf', now = new Date()): string {
  return `item-sales-summary-${safeDate(now)}.${extension}`;
}
