import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderStockPdf } from '../src/modules/inventory-reporting/pdf/stock-pdf.js';
import { renderDistributionPdf } from '../src/modules/inventory-reporting/pdf/distribution-pdf.js';
import { renderAdditionsPdf } from '../src/modules/inventory-reporting/pdf/additions-pdf.js';
import { renderValuationPdf } from '../src/modules/inventory-reporting/pdf/valuation-pdf.js';
import { createValuationPdfProjection } from '../src/modules/inventory-reporting/pdf/valuation-view.js';
import { syntheticBranding, syntheticPdfReports } from './fixtures/inventory-reporting-pdf-synthetic.js';

const outputDirectory = '/tmp/bookshop-management-r3-preview';
await mkdir(outputDirectory, { recursive: true });
const outputs = [
  ['SyntheticBookshop_Stock_Report_2026-11-30.pdf', await renderStockPdf(syntheticPdfReports.stock, syntheticBranding)],
  ['SyntheticBookshop_Stock_Distribution_2026-11-30.pdf', await renderDistributionPdf(syntheticPdfReports.distribution, syntheticBranding)],
  ['SyntheticBookshop_Stock_Additions_2026-11-30.pdf', await renderAdditionsPdf(syntheticPdfReports.additions, syntheticBranding)],
  ['SyntheticBookshop_Stock_Valuation_2026-11-30.pdf', await renderValuationPdf(createValuationPdfProjection(syntheticPdfReports), syntheticBranding)],
] as const;
for (const [filename, buffer] of outputs) {
  const path = join(outputDirectory, filename);
  // Never replace a preview from an earlier run; choose an empty output path first.
  await writeFile(path, buffer, { flag: 'wx', mode: 0o600 });
  process.stdout.write(`${path}\t${buffer.length} bytes\n`);
}
