import type { calculateReports } from '../calculations.js';
import type { ReportScope } from '../auth.js';
import { PdfRenderError, MAX_PDF_BYTES, type PdfBranding } from './shared.js';
import { renderStockPdf } from './stock-pdf.js';
import { renderDistributionPdf } from './distribution-pdf.js';
import { renderAdditionsPdf } from './additions-pdf.js';
import { createValuationPdfProjection } from './valuation-view.js';
import { renderValuationPdf } from './valuation-pdf.js';
import { inventoryPdfFilename } from './filenames.js';

type ReportSet = ReturnType<typeof calculateReports>;
const MAX_BUNDLE_BYTES = 24 * 1024 * 1024;
export interface BundledInventoryPdf { report: 'stock' | 'distribution' | 'additions' | 'valuation'; filename: string; contentType: 'application/pdf'; snapshotId: string; buffer: Buffer }

/** Internal in-memory renderer. Caller must pass the R2 digest DTO and authenticated scope. */
export async function renderInventoryPdfBundle(reports: ReportSet, scope: ReportScope, branding: PdfBranding): Promise<BundledInventoryPdf[]> {
  const keys = scope === 'valuation' ? ['stock', 'distribution', 'additions', 'valuation'] as const : ['stock', 'distribution', 'additions'] as const;
  const snapshotIds = new Set(keys.map((key) => reports[key].metadata.snapshotId));
  if (snapshotIds.size !== 1) throw new PdfRenderError(422, 'PDF_SNAPSHOT_MISMATCH', 'The requested reports do not share one inventory snapshot.');
  const snapshotId = [...snapshotIds][0];
  const outputs: BundledInventoryPdf[] = [];
  let bundleBytes = 0;
  for (const key of keys) {
    const buffer = key === 'stock' ? await renderStockPdf(reports.stock, branding)
      : key === 'distribution' ? await renderDistributionPdf(reports.distribution, branding)
        : key === 'additions' ? await renderAdditionsPdf(reports.additions, branding)
          : await renderValuationPdf(createValuationPdfProjection(reports), branding);
    bundleBytes += buffer.length;
    if (bundleBytes > MAX_BUNDLE_BYTES) throw new PdfRenderError(413, 'PDF_BUNDLE_TOO_LARGE', 'The in-memory PDF bundle exceeds its size limit.');
    outputs.push({ report: key, filename: inventoryPdfFilename(key, reports[key].metadata.reportDate), contentType: 'application/pdf', snapshotId, buffer });
  }
  return outputs;
}
