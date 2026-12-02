import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReports } from '../src/modules/inventory-reporting/calculations.js';
import { renderStockPdf } from '../src/modules/inventory-reporting/pdf/stock-pdf.js';
import { renderDistributionPdf } from '../src/modules/inventory-reporting/pdf/distribution-pdf.js';
import { stockDistributionPdfColumns } from '../src/modules/inventory-reporting/pdf/distribution-pdf.js';
import { renderAdditionsPdf } from '../src/modules/inventory-reporting/pdf/additions-pdf.js';
import { stockAdditionPdfColumns } from '../src/modules/inventory-reporting/pdf/additions-pdf.js';
import { renderValuationPdf } from '../src/modules/inventory-reporting/pdf/valuation-pdf.js';
import { createValuationPdfProjection } from '../src/modules/inventory-reporting/pdf/valuation-view.js';
import { createDistributionPdfProjection } from '../src/modules/inventory-reporting/pdf/distribution-view.js';
import { formatDataQualityWarning, formatLkr, formatStockStatus, resolveReportFont, sumDecimalStrings } from '../src/modules/inventory-reporting/pdf/shared.js';
import { createInventoryPdfHandlers } from '../src/modules/inventory-reporting/pdf/http.js';
import { inventoryPdfFilename } from '../src/modules/inventory-reporting/pdf/filenames.js';
import { createReportAuth } from '../src/modules/inventory-reporting/auth.js';
import { renderInventoryPdfBundle } from '../src/modules/inventory-reporting/pdf/bundle.js';
import { syntheticBranding, syntheticPdfData, syntheticPdfReports } from './fixtures/inventory-reporting-pdf-synthetic.js';

function pageCount(pdf: Buffer): number { return (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length; }
function assertPdf(pdf: Buffer, title: string) {
  assert.equal(pdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdf.length > 2_000);
  assert.ok(pdf.toString('latin1').includes(title));
  assert.ok(pdf.toString('latin1').includes('/BaseFont /Helvetica'));
  assert.ok(pdf.toString('latin1').includes('/BaseFont /Helvetica-Bold'));
  assert.ok(pageCount(pdf) >= 1);
}

test('all four synthetic report renderers produce landscape PDF output with titles and page objects', async () => {
  const stock = await renderStockPdf(syntheticPdfReports.stock, syntheticBranding);
  const distribution = await renderDistributionPdf(syntheticPdfReports.distribution, syntheticBranding);
  const additions = await renderAdditionsPdf(syntheticPdfReports.additions, syntheticBranding);
  const valuation = await renderValuationPdf(createValuationPdfProjection(syntheticPdfReports), syntheticBranding);
  assertPdf(stock, 'Inventory Stock Report');
  assertPdf(distribution, 'Stock Distribution Report');
  assertPdf(additions, 'Stock Addition History');
  assertPdf(valuation, 'Inventory Stock Valuation');
  for (const pdf of [stock, distribution, additions, valuation]) assert.match(pdf.toString('latin1'), /NotoSansSinhala/);
});

test('multi-page renderers use continuation pages and return complete page-numbered documents', async () => {
  const data = structuredClone(syntheticPdfData);
  for (let index = 5; index <= 124; index += 1) {
    const id = `preview-${index}`;
    const sku = String(index).padStart(3, '0');
    data.items.push({ id, sku, nameEn: `Synthetic long-name notebook ${sku} · ${'pagination '.repeat(8)}`, nameSi: '', isActive: index % 2 === 0, costPrice: '1.00', inventoryExists: true, quantity: 1, threshold: 0 });
    data.movements.push({ itemId: id, reason: 'opening_stock', quantity: 1, positiveQuantity: 1, negativeQuantity: 0, count: 1, referenceKind: 'none' });
    const createdAt = new Date(Date.UTC(2026, 10, 30, 0, index % 60)).toISOString();
    data.additions.push({ id: `event-${index}`, itemId: id, reason: 'opening_stock', quantity: 1, createdAt, actorDisplay: null });
  }
  data.additionEventCount = data.additions.length;
  const reports = calculateReports(data, {
    schemaVersion: '1.0', snapshotId: 'SYNTHETIC-MULTIPAGE', snapshotAt: data.snapshotAt,
    generatedAt: '2026-11-30T16:30:01.000Z', reportDate: '2026-11-30',
  });
  const outputs = [
    await renderStockPdf(reports.stock, syntheticBranding),
    await renderDistributionPdf(reports.distribution, syntheticBranding),
    await renderAdditionsPdf(reports.additions, syntheticBranding),
    await renderValuationPdf(createValuationPdfProjection(reports), syntheticBranding),
  ];
  assert.ok(outputs.every((pdf) => pageCount(pdf) > 1));
});

test('synthetic reports preserve leading zeros, additional company totals, and exact LKR strings', () => {
  assert.equal(syntheticPdfReports.stock.items[0].sku, '001');
  assert.equal(syntheticPdfReports.distribution.items[0].otherCompanyQuantity, 1);
  assert.equal(createDistributionPdfProjection(syntheticPdfReports.distribution).totals.otherCompanyQuantity, 1);
  assert.equal(formatLkr('-868990.75'), '-LKR 868,990.75');
  assert.equal(sumDecimalStrings(['1915747.00', '-868990.75']), '1046756.25');
  assert.equal(sumDecimalStrings(['1.20', null]), null);
  assert.equal(formatStockStatus('LOW_STOCK'), 'Low stock');
  assert.equal(formatStockStatus('NEGATIVE_STOCK'), 'Negative stock');
  assert.equal(resolveReportFont('Inventory SKU 001'), 'Helvetica');
  assert.equal(resolveReportFont('Inventory SKU 001', true), 'Helvetica-Bold');
  assert.equal(resolveReportFont('සිංහල Item 001', true), 'InventoryReportUnicode');
  assert.equal(formatDataQualityWarning('COST_MISSING'), 'One or more items have no catalog cost; affected valuation amounts are unknown.');
  assert.equal(formatDataQualityWarning('STOCK_ALERT_INCONSISTENCIES:3'), 'Persisted unresolved alerts differ from calculated stock status (3 records/items).');
});

test('addition actor and distribution unmapped/Omega columns have readable layout widths', () => {
  const additionColumns = stockAdditionPdfColumns(785.89);
  assert.ok(additionColumns.find((column) => column.key === 'actor')!.width > 100);
  assert.ok(additionColumns.find((column) => column.key === 'name')!.width < 250);
  assert.equal(additionColumns.find((column) => column.key === 'actor')!.wrap, true);

  const distributionColumns = stockDistributionPdfColumns(785.89);
  assert.equal(distributionColumns.find((column) => column.label === 'Unmapped Qty')?.width, 55);
  assert.equal(distributionColumns.find((column) => column.label === 'Omega 1')?.width, 42);
  assert.equal(distributionColumns.find((column) => column.label === 'Omega 2')?.width, 42);
  assert.ok(distributionColumns.find((column) => column.key === 'col-1')!.width > 100);
  assert.equal(distributionColumns.length, 15);
});

test('valuation and distribution projections consume finalized R2 rows without changing their source', () => {
  const stockRowsBefore = structuredClone(syntheticPdfReports.stock.items);
  const valuation = createValuationPdfProjection(syntheticPdfReports);
  assert.equal(valuation.items.find((row) => row.sku === '002')?.isActive, false);
  assert.equal(valuation.items.find((row) => row.sku === '002')?.unitCost, null);
  assert.equal(valuation.items.find((row) => row.sku === '002')?.estimatedNetInventoryValue, null);
  assert.equal(valuation.costQuality.missingCostCount, 1);
  assert.equal(valuation.summary.estimatedAddedValue, null);
  assert.deepEqual(syntheticPdfReports.stock.items, stockRowsBefore);
});

test('empty reports and incomplete addition history are rendered safely or rejected explicitly', async () => {
  const empty = structuredClone(syntheticPdfReports);
  empty.stock.items = [];
  empty.stock.summary.totalItems = 0;
  empty.stock.summary.activeItems = 0;
  empty.stock.summary.inactiveItems = 0;
  const emptyPdf = await renderStockPdf(empty.stock, syntheticBranding);
  assertPdf(emptyPdf, 'Inventory Stock Report');
  const incomplete = structuredClone(syntheticPdfReports.additions);
  incomplete.events.pop();
  await assert.rejects(() => renderAdditionsPdf(incomplete, syntheticBranding), (error: unknown) => (error as { code?: string }).code === 'ADDITION_HISTORY_INCOMPLETE');
  const oversized = structuredClone(syntheticPdfReports.additions);
  oversized.summary.eventCount = 20_001;
  await assert.rejects(() => renderAdditionsPdf(oversized, syntheticBranding), (error: unknown) => (error as { status?: number }).status === 413);
});

test('all four empty report datasets still produce valid PDFs', async () => {
  const reports = calculateReports({ ...structuredClone(syntheticPdfData), items: [], movements: [], invoices: [], additions: [], additionEventCount: 0, alerts: [] }, {
    schemaVersion: '1.0', snapshotId: 'SYNTHETIC-EMPTY', snapshotAt: syntheticPdfData.snapshotAt,
    generatedAt: '2026-11-30T16:30:01.000Z', reportDate: '2026-11-30',
  });
  const outputs = [await renderStockPdf(reports.stock, syntheticBranding), await renderDistributionPdf(reports.distribution, syntheticBranding), await renderAdditionsPdf(reports.additions, syntheticBranding), await renderValuationPdf(createValuationPdfProjection(reports), syntheticBranding)];
  assert.ok(outputs.every((pdf) => pdf.subarray(0, 5).toString('ascii') === '%PDF-'));
});

test('bundle selection is allowlisted and every included file shares one snapshot ID', async () => {
  const operational = await renderInventoryPdfBundle(syntheticPdfReports, 'operational', syntheticBranding);
  const authorized = await renderInventoryPdfBundle(syntheticPdfReports, 'valuation', syntheticBranding);
  assert.deepEqual(operational.map((file) => file.report), ['stock', 'distribution', 'additions']);
  assert.deepEqual(authorized.map((file) => file.report), ['stock', 'distribution', 'additions', 'valuation']);
  assert.ok([...operational, ...authorized].every((file) => file.snapshotId === 'SYNTHETIC-R3-PREVIEW-001'));
  assert.equal(operational.some((file) => file.report === 'valuation'), false);
});

test('PDF HTTP handler uses one supplied snapshot, emits safe headers, and never reads costs for operational access', async () => {
  let options: unknown;
  const headers: Record<string, string> = {};
  let status = 0;
  let body: unknown;
  const handlers = createInventoryPdfHandlers({
    generate: async (value) => { options = value; return syntheticPdfReports; },
    getBranding: async () => syntheticBranding,
    render: {
      stock: async () => Buffer.from('%PDF-stock'),
      distribution: async () => Buffer.from('%PDF-distribution'),
      additions: async () => Buffer.from('%PDF-additions'),
      valuation: async () => Buffer.from('%PDF-valuation'),
    },
  });
  const res = {
    setHeader: (name: string, value: string) => { headers[name.toLowerCase()] = value; },
    status: (value: number) => { status = value; return res; },
    set: (values: Record<string, string>) => { for (const [name, value] of Object.entries(values)) headers[name.toLowerCase()] = value; return res; },
    send: (value: unknown) => { body = value; return res; },
    json: (value: unknown) => { body = value; return res; },
  };
  await handlers.stock({} as never, res as never, (() => undefined) as never);
  assert.deepEqual(options, { includeAdditionEvents: false, includeValuation: false });
  assert.equal(status, 200);
  assert.equal(headers['content-type'], 'application/pdf');
  assert.equal(headers['cache-control'], 'private, no-store, max-age=0');
  assert.equal(headers['content-disposition'], 'attachment; filename="Bookshop_Stock_Report_2026-11-30.pdf"');
  assert.ok(Buffer.isBuffer(body));
});

test('PDF filenames use only the report date and fixed safe prefixes', () => {
  assert.equal(inventoryPdfFilename('valuation', '2026-11-30'), 'Bookshop_Stock_Valuation_2026-11-30.pdf');
  assert.throws(() => inventoryPdfFilename('stock', '../secrets'));
});

test('operational bearer credentials are denied valuation scope before the PDF handler can run', () => {
  const operational = 'synthetic-operational-token-with-at-least-32-characters';
  const financial = 'synthetic-financial-token-with-at-least-32-characters';
  const req = { get: (name: string) => name.toLowerCase() === 'authorization' ? `Bearer ${operational}` : undefined };
  let status = 200;
  let body: unknown;
  let nextCalled = false;
  const res = { locals: {}, status: (value: number) => { status = value; return res; }, json: (value: unknown) => { body = value; return res; } };
  createReportAuth({ operational, valuation: financial }, ['valuation'])(req as never, res as never, () => { nextCalled = true; });
  assert.equal(status, 403);
  assert.equal(nextCalled, false);
  assert.equal((body as { code: string }).code, 'REPORT_FORBIDDEN');
});

test('synthetic all-item source fixture includes zero, negative, inactive, Sinhala, and missing inventory cases', () => {
  assert.equal(syntheticPdfData.items.length, 4);
  assert.ok(syntheticPdfData.items.some((item) => item.sku === '001'));
  assert.ok(syntheticPdfData.items.some((item) => !item.isActive));
  assert.ok(syntheticPdfData.items.some((item) => item.nameEn.includes('ගණිත')));
  assert.ok(syntheticPdfData.items.some((item) => item.quantity === 0));
  assert.ok(syntheticPdfData.items.some((item) => item.quantity !== null && item.quantity < 0));
  assert.ok(syntheticPdfData.items.some((item) => !item.inventoryExists));
});
