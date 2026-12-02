import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { ReportMetadata } from '../types.js';
import { APPLICATION_IDENTITY } from '../../settings/business-profile.js';

const FONT_PATH = fileURLToPath(new URL('../../../../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf', import.meta.url));
const FONT = 'InventoryReportUnicode';
export const PDF_MARGIN = 28;
export const PDF_FOOTER = 22;
export const MAX_PDF_ROWS = 20_000;
export const MAX_PDF_PAGES = 500;
export const MAX_PDF_BYTES = 12 * 1024 * 1024;
export const COLORS = {
  navy: '#233F62',
  navyLight: '#DDE6F0',
  text: '#263445',
  muted: '#526174',
  rule: '#D4DCE5',
  zebra: '#F4F6F8',
  negative: '#A12622',
  warning: '#8A5416',
  white: '#FFFFFF',
};

export interface PdfLogo { buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' }
export interface PdfBranding { name: string; tagline?: string | null; address?: string | null; phone?: string | null; email?: string | null; logo: PdfLogo | null }
export interface PdfColumn { key: string; label: string; width: number; align?: 'left' | 'center' | 'right'; wrap?: boolean }
export interface PdfDocumentContext {
  doc: PDFKit.PDFDocument;
  chunks: Buffer[];
  done: Promise<void>;
  metadata: ReportMetadata;
  branding: PdfBranding;
  title: string;
  subtitle?: string;
  confidential: boolean;
  pageWidth: number;
  pageHeight: number;
  contentWidth: number;
  bodyY: number;
  tableFontSize: number;
}

export class PdfRenderError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}

export function formatColomboTimestamp(value: string | Date): string {
  return new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
export function formatQuantity(value: number | null): string {
  if (value === null) return 'Unknown';
  if (!Number.isSafeInteger(value)) throw new PdfRenderError(422, 'PDF_INVALID_QUANTITY', 'A report quantity cannot be safely formatted.');
  return value.toLocaleString('en-LK');
}
export function formatLkr(value: string | null): string {
  if (value === null) return 'Unknown';
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new PdfRenderError(422, 'PDF_INVALID_MONEY', 'A report monetary value cannot be safely formatted.');
  const sign = match[1] ? '-' : '';
  const whole = BigInt(match[2]).toLocaleString('en-US');
  return `${sign}LKR ${whole}.${(match[3] ?? '').padEnd(2, '0')}`;
}

const STOCK_STATUS_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  LOW_STOCK: 'Low stock',
  OUT_OF_STOCK: 'Out of stock',
  NEGATIVE_STOCK: 'Negative stock',
  MISSING_INVENTORY: 'Missing inventory',
};

export function formatStockStatus(value: string | null): string {
  return value === null ? 'Status unavailable' : STOCK_STATUS_LABELS[value] ?? value.replaceAll('_', ' ').toLowerCase();
}

export function formatDataQualityWarning(value: string): string {
  const [code, detail] = value.split(':', 2);
  const count = detail && /^\d+$/.test(detail) ? ` (${Number(detail).toLocaleString('en-US')} records/items)` : '';
  const descriptions: Record<string, string> = {
    UNKNOWN_MOVEMENT_REASONS: 'Unrecognized stock movement reasons are present',
    UNEXPECTED_MOVEMENT_SIGNS: 'Stock movements have unexpected quantity signs',
    COMPANY_MAPPING_INVALID: 'Required company code mappings are missing or ambiguous',
    UNMAPPED_COMPANY_QUANTITY: 'Completed student sales have no company mapping',
    MISSING_STOCK_THRESHOLDS: 'Items are missing minimum stock thresholds',
    ADDITIONAL_COMPANY_CODES: 'Completed student sales include additional company codes',
    MISSING_UNMATCHED_OR_AMBIGUOUS_MOVEMENT_REFERENCES: 'Stock movements have missing, unmatched, or ambiguous invoice references',
    STOCK_ALERT_INCONSISTENCIES: 'Persisted unresolved alerts differ from calculated stock status',
    ADDITION_HISTORY_NOT_RETURNED: 'All-time stock addition history is incomplete',
    COST_MISSING: 'One or more items have no catalog cost; affected valuation amounts are unknown',
    COST_INVALID: 'One or more catalog costs are invalid',
    ZERO_CATALOG_COST: 'One or more catalog costs are zero',
    VALUATION_TOTALS_INCOMPLETE: 'Valuation totals are incomplete because inventory or costs are missing',
  };
  const description = descriptions[code] ?? code.replaceAll('_', ' ').toLowerCase();
  if (!detail || /^\d+$/.test(detail)) return `${description}${count}.`;
  return `${description}: ${detail.replaceAll('_', ' ')}.`;
}

export function sumDecimalStrings(values: Array<string | null>): string | null {
  if (values.some((value) => value === null)) return null;
  let cents = 0n;
  for (const value of values as string[]) {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
    if (!match) throw new PdfRenderError(422, 'PDF_INVALID_MONEY', 'A report monetary value cannot be safely totaled.');
    const absolute = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
    cents += match[1] ? -absolute : absolute;
  }
  const sign = cents < 0n ? '-' : '';
  const absolute = cents < 0n ? -cents : cents;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

function registerFont(doc: PDFKit.PDFDocument) { doc.registerFont(FONT, FONT_PATH); }

const SINHALA_RE = /[\u0D80-\u0DFF]/u;
export function resolveReportFont(text: string, bold = false): string {
  if (SINHALA_RE.test(text)) return FONT;
  return bold ? 'Helvetica-Bold' : 'Helvetica';
}
function beginStream(doc: PDFKit.PDFDocument) {
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
  return { chunks, done };
}

export function startPdf(input: { title: string; subtitle?: string; metadata: ReportMetadata; branding: PdfBranding; confidential?: boolean; tableFontSize?: number }): PdfDocumentContext {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margins: { top: PDF_MARGIN, right: PDF_MARGIN, bottom: PDF_MARGIN, left: PDF_MARGIN }, bufferPages: true, compress: false, info: { Title: input.title, Author: input.branding.name, Subject: `Snapshot ${input.metadata.snapshotId}`, Creator: APPLICATION_IDENTITY, CreationDate: new Date(input.metadata.generatedAt) } });
  registerFont(doc);
  const { chunks, done } = beginStream(doc);
  const context = { doc, chunks, done, metadata: input.metadata, branding: input.branding, title: input.title, subtitle: input.subtitle, confidential: Boolean(input.confidential), pageWidth: doc.page.width, pageHeight: doc.page.height, contentWidth: doc.page.width - PDF_MARGIN * 2, bodyY: 0, tableFontSize: input.tableFontSize ?? 9 } satisfies PdfDocumentContext;
  context.bodyY = drawHeading(context, true);
  return context;
}

function drawHeading(context: PdfDocumentContext, firstPage: boolean): number {
  const { doc, branding, metadata, title } = context;
  const x = PDF_MARGIN;
  let y = firstPage ? 20 : PDF_MARGIN;
  if (firstPage && branding.logo) {
    try { doc.image(branding.logo.buffer, x, y, { fit: [52, 38], align: 'center', valign: 'center' }); } catch { /* Keep the text brand if the stored logo cannot be decoded. */ }
  }
  const brandX = x + (firstPage && branding.logo ? 62 : 0);
  const businessName = branding.name || APPLICATION_IDENTITY;
  doc.font(resolveReportFont(businessName, true)).fontSize(firstPage ? 16 : 10).fillColor(COLORS.navy).text(businessName, brandX, y, { width: context.contentWidth - (brandX - x), lineBreak: false, ellipsis: true, characterSpacing: 0 });
  if (firstPage) {
    const details = [branding.tagline, branding.address, branding.phone, branding.email].filter((part): part is string => Boolean(part?.trim()));
    if (details.length) doc.font(resolveReportFont(details.join(' · '))).fontSize(9).fillColor(COLORS.muted).text(details.join(' · '), brandX, y + 20, { width: context.contentWidth - (brandX - x), lineBreak: false, ellipsis: true, characterSpacing: 0 });
    y += branding.logo ? 40 : 36;
    doc.moveTo(x, y).lineTo(x + context.contentWidth, y).lineWidth(0.7).strokeColor(COLORS.rule).stroke();
    y += 10;
    doc.font(resolveReportFont(title, true)).fontSize(14).fillColor(COLORS.navy).text(title, x, y, { lineBreak: false, characterSpacing: 0 });
    y += 19;
    if (context.subtitle) {
      doc.font(resolveReportFont(context.subtitle, true)).fontSize(9).fillColor(COLORS.text).text(context.subtitle, x, y, { lineBreak: false, ellipsis: true, width: context.contentWidth, characterSpacing: 0 });
      y += 13;
    }
    const periodLine = `Period: ${metadata.period.type === 'all_time' ? 'All Time' : 'Current snapshot'} · Scope: All items (active and inactive) · Time zone: Asia/Colombo`;
    doc.font(resolveReportFont(periodLine)).fontSize(8.5).fillColor(COLORS.muted)
      .text(periodLine, x, y, { width: context.contentWidth, lineBreak: false, ellipsis: true, characterSpacing: 0 });
    y += 12;
    const timestampLine = `Generated: ${formatColomboTimestamp(metadata.generatedAt)} · Snapshot: ${formatColomboTimestamp(metadata.snapshotAt)} · ID: ${metadata.snapshotId}`;
    doc.font(resolveReportFont(timestampLine)).fontSize(8.5).fillColor(COLORS.muted).text(timestampLine, x, y, { width: context.contentWidth, lineBreak: false, ellipsis: true, characterSpacing: 0 });
    y += 13;
    if (context.confidential) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.negative).text('CONFIDENTIAL — AUTHORIZED MANAGEMENT ONLY', x, y, { lineBreak: false, characterSpacing: 0 });
      y += 12;
    }
    return y + 2;
  }
  const runningLine = `${title} · ${metadata.reportDate} · Snapshot ${metadata.snapshotId}`;
  doc.font(resolveReportFont(runningLine)).fontSize(8).fillColor(COLORS.muted)
    .text(runningLine, x, y + 11, { width: context.contentWidth, lineBreak: false, ellipsis: true, characterSpacing: 0 });
  return y + 25;
}

export function startSectionPage(context: PdfDocumentContext): number {
  context.doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: PDF_MARGIN, right: PDF_MARGIN, bottom: PDF_MARGIN, left: PDF_MARGIN } });
  return drawHeading(context, false);
}

export function drawSummary(context: PdfDocumentContext, entries: Array<[string, string]>, startY: number): number {
  const { doc, contentWidth } = context;
  const cols = 4;
  const colWidth = contentWidth / cols;
  const cellHeight = 34;
  let y = startY;
  for (let i = 0; i < entries.length; i += cols) {
    for (let j = 0; j < cols && i + j < entries.length; j += 1) {
      const [label, value] = entries[i + j];
      const x = PDF_MARGIN + j * colWidth;
      doc.font(resolveReportFont(label)).fontSize(9).fillColor(COLORS.muted).text(label, x + 5, y + 2, { width: colWidth - 10, lineBreak: false, ellipsis: true, characterSpacing: 0 });
      doc.font(resolveReportFont(value, true)).fontSize(11).fillColor(value.startsWith('-') ? COLORS.negative : COLORS.text).text(value, x + 5, y + 16, { width: colWidth - 10, lineBreak: false, ellipsis: true, characterSpacing: 0 });
    }
    y += cellHeight;
  }
  doc.moveTo(PDF_MARGIN, y).lineTo(PDF_MARGIN + contentWidth, y).lineWidth(0.45).strokeColor(COLORS.rule).stroke();
  return y + 7;
}

export function drawWarnings(context: PdfDocumentContext, warnings: string[], y: number): number {
  if (!warnings.length) return y;
  const { doc, contentWidth, pageHeight } = context;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.warning).text('DATA QUALITY', PDF_MARGIN, y, { lineBreak: false });
  y += 12;
  for (const warning of warnings) {
    const text = `• ${formatDataQualityWarning(warning)}`;
    const font = resolveReportFont(text);
    doc.font(font).fontSize(8.5).fillColor(COLORS.warning);
    const height = Math.max(11, doc.heightOfString(text, { width: contentWidth - 8, lineGap: 1 }));
    if (y + height > pageHeight - PDF_MARGIN - PDF_FOOTER) {
      context.doc.addPage();
      y = drawHeading(context, false);
    }
    doc.text(text, PDF_MARGIN + 4, y, { width: contentWidth - 8, height, lineGap: 1.2, characterSpacing: 0 });
    y += height + 2;
  }
  return y + 3;
}

export function drawTableHeader(context: PdfDocumentContext, columns: PdfColumn[], y: number): number {
  const { doc } = context;
  doc.font('Helvetica-Bold').fontSize(context.tableFontSize);
  const height = Math.max(28, ...columns.map((column) => {
    doc.font(resolveReportFont(column.label, true)).fontSize(context.tableFontSize);
    return doc.heightOfString(column.label, { width: column.width - 8, lineGap: 1 }) + 10;
  }));
  doc.rect(PDF_MARGIN, y, context.contentWidth, height).fill(COLORS.navy);
  let x = PDF_MARGIN;
  for (const column of columns) {
    doc.font(resolveReportFont(column.label, true)).fontSize(context.tableFontSize).fillColor(COLORS.white).text(column.label, x + 4, y + 5, { width: column.width - 8, height: height - 8, align: column.align ?? 'left', lineGap: 1, characterSpacing: 0 });
    x += column.width;
  }
  return y + height;
}

export function measureTableRowHeight(context: PdfDocumentContext, columns: PdfColumn[], values: Array<string | number | null>, options: { bold?: boolean; labelRow?: boolean } = {}): number {
  const { doc } = context;
  const asText = values.map((v) => v === null ? 'Unknown' : String(v));
  const fontSize = context.tableFontSize;
  const heights = columns.map((column, i) => {
    const text = asText[i] || '—';
    doc.font(resolveReportFont(text, options.bold)).fontSize(fontSize);
    return Math.max(11, doc.heightOfString(text, { width: column.width - 8, lineGap: 1.2 }));
  });
  return Math.max(options.labelRow ? 25 : 22, ...heights) + 7;
}

export function drawTableRow(context: PdfDocumentContext, columns: PdfColumn[], values: Array<string | number | null>, y: number, rowIndex: number, options: { bold?: boolean; labelRow?: boolean } = {}): number {
  const { doc } = context;
  const asText = values.map((v) => v === null ? 'Unknown' : String(v));
  const height = measureTableRowHeight(context, columns, values, options);
  const bottom = context.pageHeight - PDF_MARGIN - PDF_FOOTER;
  if (y + height > bottom) throw new PdfRenderError(413, 'PDF_ROW_TOO_TALL', 'A report row exceeds the available page height.');
  if (options.labelRow) doc.rect(PDF_MARGIN, y, context.contentWidth, height).fill(COLORS.navyLight);
  else if (rowIndex % 2 === 1) doc.rect(PDF_MARGIN, y, context.contentWidth, height).fill(COLORS.zebra);
  doc.rect(PDF_MARGIN, y, context.contentWidth, height).lineWidth(0.3).strokeColor(COLORS.rule).stroke();
  let x = PDF_MARGIN;
  columns.forEach((column, index) => {
    const value = asText[index];
    const negative = /^-/.test(value) || /NEGATIVE_STOCK/.test(value);
    doc.font(resolveReportFont(value, options.bold)).fontSize(context.tableFontSize)
      .fillColor(negative ? COLORS.negative : COLORS.text)
      .text(value || '—', x + 4, y + 3, { width: column.width - 8, height: height - 5, align: column.align ?? 'left', lineGap: 1.2, ellipsis: true, lineBreak: column.wrap !== false, characterSpacing: 0 });
    x += column.width;
  });
  return y + height;
}

export function startContinuationPage(context: PdfDocumentContext, columns: PdfColumn[]): number {
  context.doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: PDF_MARGIN, right: PDF_MARGIN, bottom: PDF_MARGIN, left: PDF_MARGIN } });
  return drawTableHeader(context, columns, drawHeading(context, false));
}

export async function finishPdf(context: PdfDocumentContext): Promise<Buffer> {
  const { doc, chunks, done } = context;
  const pages = doc.bufferedPageRange();
  if (pages.count > MAX_PDF_PAGES) {
    doc.end();
    await done;
    throw new PdfRenderError(413, 'PDF_TOO_MANY_PAGES', `The report exceeds the ${MAX_PDF_PAGES}-page limit.`);
  }
  for (let index = 0; index < pages.count; index += 1) {
    doc.switchToPage(pages.start + index);
    const footer = `${context.confidential ? 'CONFIDENTIAL · ' : ''}${APPLICATION_IDENTITY} · ${context.metadata.reportDate} · Page ${index + 1} of ${pages.count}`;
    doc.font(resolveReportFont(footer)).fontSize(8).fillColor(COLORS.muted).text(footer, PDF_MARGIN, context.pageHeight - PDF_MARGIN - 16, { width: context.contentWidth, align: 'center', lineBreak: false, characterSpacing: 0 });
  }
  doc.end();
  await done;
  const buffer = Buffer.concat(chunks);
  if (buffer.length > MAX_PDF_BYTES) throw new PdfRenderError(413, 'PDF_TOO_LARGE', 'The generated PDF exceeds the configured response size limit.');
  return buffer;
}
