import type { RequestHandler } from 'express';
import { prisma } from '../../../config/database.js';
import { getBusinessLogoForDocument } from '../../settings/logo-routes.js';
import { generateReports } from '../snapshot-service.js';
import type { calculateReports } from '../calculations.js';
import { PdfRenderError, type PdfBranding, MAX_PDF_BYTES } from './shared.js';
import { renderStockPdf } from './stock-pdf.js';
import { renderDistributionPdf } from './distribution-pdf.js';
import { renderAdditionsPdf } from './additions-pdf.js';
import { createValuationPdfProjection } from './valuation-view.js';
import { renderValuationPdf } from './valuation-pdf.js';
import { inventoryPdfFilename } from './filenames.js';

type ReportSet = ReturnType<typeof calculateReports>;
type PdfKey = 'stock' | 'distribution' | 'additions' | 'valuation';
type Generator = typeof generateReports;
export interface PdfDependencies {
  generate: Generator;
  getBranding: () => Promise<PdfBranding>;
  render: Record<PdfKey, (reports: ReportSet, branding: PdfBranding) => Promise<Buffer>>;
}

function safeBusinessInfo(value: unknown): Omit<PdfBranding, 'logo'> {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const text = (key: string) => typeof record[key] === 'string' && (record[key] as string).trim() ? (record[key] as string).trim() : null;
  return { name: text('name') ?? 'Kumari Enterprise', tagline: text('tagline'), address: text('address'), phone: text('phone'), email: text('email') };
}

async function loadBranding(): Promise<PdfBranding> {
  const [setting, logo] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: 'business_info' }, select: { value: true } }).catch(() => null),
    getBusinessLogoForDocument().catch(() => null),
  ]);
  return { ...safeBusinessInfo(setting?.value), logo };
}

const defaultDependencies: PdfDependencies = {
  generate: generateReports,
  getBranding: loadBranding,
  render: {
    stock: async (reports, branding) => renderStockPdf(reports.stock, branding),
    distribution: async (reports, branding) => renderDistributionPdf(reports.distribution, branding),
    additions: async (reports, branding) => renderAdditionsPdf(reports.additions, branding),
    valuation: async (reports, branding) => renderValuationPdf(createValuationPdfProjection(reports), branding),
  },
};

function safeFailure(error: unknown, res: Parameters<RequestHandler>[1]) {
  const failure = error as { status?: number; code?: string };
  if (failure.status === 413 && failure.code) {
    return res.status(413).json({ error: failure.code === 'ADDITION_HISTORY_TOO_LARGE' ? 'The complete all-time addition history exceeds the supported limit.' : 'The report exceeds the supported PDF resource limit.', code: failure.code });
  }
  if (error instanceof PdfRenderError) return res.status(error.status).json({ error: error.message, code: error.code });
  return res.status(503).json({ error: 'PDF report is temporarily unavailable', code: 'PDF_REPORT_UNAVAILABLE' });
}

export function createInventoryPdfHandlers(dependencies: PdfDependencies = defaultDependencies): Record<PdfKey, RequestHandler> {
  const make = (key: PdfKey): RequestHandler => async (_req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    try {
      // This handler runs after the route's scope middleware, before any snapshot or render work.
      const reports = await dependencies.generate({ includeAdditionEvents: key === 'additions', includeValuation: key === 'valuation' });
      const branding = await dependencies.getBranding();
      const buffer = await dependencies.render[key](reports, branding);
      if (buffer.length > MAX_PDF_BYTES) throw new PdfRenderError(413, 'PDF_TOO_LARGE', 'The generated PDF exceeds the response size limit.');
      const filename = inventoryPdfFilename(key, reports[key].metadata.reportDate);
      res.status(200).set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      }).send(buffer);
    } catch (error) {
      safeFailure(error, res);
    }
  };
  return { stock: make('stock'), distribution: make('distribution'), additions: make('additions'), valuation: make('valuation') };
}
