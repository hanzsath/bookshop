import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finished } from 'node:stream/promises';
import ExcelJS from 'exceljs';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createAuthenticate } from '../src/middleware/authenticate.js';
import { authorize, hasRolePermission } from '../src/middleware/authorize.js';
import { validate } from '../src/middleware/validate.js';
import {
  assertOtherInvoiceBulkResultWithinLimits,
  buildOtherInvoiceBulkWhere,
  OtherInvoiceBulkExcelQuerySchema,
  OTHER_INVOICE_BULK_MAX_INVOICES,
  OTHER_INVOICE_BULK_MAX_LINES,
  otherInvoiceBulkDownloadHeaders,
  safeOtherInvoiceBulkFilename,
} from '../src/modules/other-invoices/export-rules.js';
import {
  writeOtherInvoiceBulkWorkbook,
  type BulkInvoiceLine,
  type BulkInvoiceSummary,
} from '../src/modules/other-invoices/bulk-excel.js';

const DEFAULT_QUERY = {
  from: '2026-01-01',
  to: '2026-01-31',
  status: 'all' as const,
  includeVoided: false,
  generatedAt: new Date('2026-02-01T12:30:00.000Z'),
};

async function* values<T>(input: T[]): AsyncGenerator<T> {
  yield* input;
}

async function loadWorkbook(
  invoices: BulkInvoiceSummary[],
  lines: BulkInvoiceLine[],
): Promise<ExcelJS.Workbook> {
  const directory = await mkdtemp(join(tmpdir(), 'other-invoice-bulk-test-'));
  const file = join(directory, 'report.xlsx');
  const stream = createWriteStream(file, { flags: 'wx', mode: 0o600 });
  try {
    await writeOtherInvoiceBulkWorkbook(stream, {
      ...DEFAULT_QUERY,
      statusFilter: 'All statuses',
      invoices: values(invoices),
      lines: values(lines),
    });
    await finished(stream);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await readFile(file));
    return workbook;
  } finally {
    stream.destroy();
    await finished(stream).catch(() => undefined);
    await rm(directory, { recursive: true, force: true });
  }
}

function invoice(overrides: Partial<BulkInvoiceSummary> = {}): BulkInvoiceSummary {
  return {
    invoiceNumber: 'INV-2026-0001',
    invoiceDate: new Date('2026-01-15T00:00:00.000Z'),
    status: 'completed',
    customerName: 'Outlet A',
    subtotal: '100.00',
    discountPercent: '10.00',
    discountAmount: '10.00',
    packingCharge: '5.00',
    grandTotal: '95.00',
    ...overrides,
  };
}

function line(overrides: Partial<BulkInvoiceLine> = {}): BulkInvoiceLine {
  return {
    invoiceNumber: 'INV-2026-0001',
    invoiceDate: new Date('2026-01-15T00:00:00.000Z'),
    status: 'completed',
    skuSnapshot: 'SKU-A',
    nameEnSnapshot: 'Snapshot English name',
    nameSiSnapshot: 'සිංහල නම',
    quantity: 2,
    unitSellingPrice: '40.00',
    lineTotal: '80.00',
    ...overrides,
  };
}

function rowContaining(sheet: ExcelJS.Worksheet, value: unknown): ExcelJS.Row | undefined {
  let found: ExcelJS.Row | undefined;
  sheet.eachRow((row) => row.eachCell((cell) => {
    if (cell.value === value) found = row;
  }));
  return found;
}

test('bulk invoice filters enforce real ordered dates, a 366-day range, and valid void options', () => {
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2026-02-30', to: '2026-03-01',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2026-02-01', to: '2026-01-31',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2025-01-01', to: '2026-01-02',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2026-01-01', to: '2026-01-31', status: 'unknown',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2026-01-01', to: '2026-01-31', unitCost: 'true',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2026-01-01', to: '2026-01-31', status: 'void',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2026-01-01', to: '2026-01-31', status: 'completed', includeVoided: 'true',
  }).success, false);
  assert.equal(OtherInvoiceBulkExcelQuerySchema.safeParse({
    from: '2024-01-01', to: '2024-12-31',
  }).success, true);

  const allDefault = OtherInvoiceBulkExcelQuerySchema.parse({
    from: '2026-01-01', to: '2026-01-31',
  });
  assert.equal(allDefault.includeVoided, false);
  assert.deepEqual(buildOtherInvoiceBulkWhere(allDefault).status, 'completed');
  assert.deepEqual(buildOtherInvoiceBulkWhere({
    ...allDefault,
    includeVoided: true,
  }).status, { in: ['completed', 'void'] });
  assert.equal(buildOtherInvoiceBulkWhere({
    ...allDefault,
    status: 'void',
    includeVoided: true,
  }).status, 'void');
  const bounded = buildOtherInvoiceBulkWhere(allDefault).invoiceDate;
  assert.equal(bounded.gte.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(bounded.lt.toISOString(), '2026-02-01T00:00:00.000Z');
  const filename = safeOtherInvoiceBulkFilename(allDefault);
  assert.equal(filename, 'other-invoices_2026-01-01_to_2026-01-31_all_completed-only.xlsx');
  assert.deepEqual(otherInvoiceBulkDownloadHeaders(filename), {
    cacheControl: 'no-store',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    contentDisposition: `attachment; filename="${filename}"`,
  });
});

test('bulk invoice limits reject over-bound results before workbook generation', () => {
  assert.doesNotThrow(() => assertOtherInvoiceBulkResultWithinLimits(
    OTHER_INVOICE_BULK_MAX_INVOICES,
    OTHER_INVOICE_BULK_MAX_LINES,
  ));
  assert.throws(
    () => assertOtherInvoiceBulkResultWithinLimits(OTHER_INVOICE_BULK_MAX_INVOICES + 1, 0),
    (error: { status?: number }) => error.status === 413,
  );
  assert.throws(
    () => assertOtherInvoiceBulkResultWithinLimits(0, OTHER_INVOICE_BULK_MAX_LINES + 1),
    (error: { status?: number }) => error.status === 413,
  );
});

test('bulk workbook separates completed and void totals and preserves stored snapshots', async () => {
  const completed = invoice();
  const voided = invoice({
    invoiceNumber: 'INV-2026-0002',
    status: 'void',
    customerName: 'Historical Outlet',
    subtotal: '50.00',
    discountPercent: '0.00',
    discountAmount: '0.00',
    packingCharge: '0.00',
    grandTotal: '50.00',
  });
  const workbook = await loadWorkbook(
    [completed, voided],
    [
      line({
        nameEnSnapshot: 'Snapshot English name '.repeat(8),
        nameSiSnapshot: 'සිංහල නම '.repeat(8),
      }),
      line({ invoiceNumber: voided.invoiceNumber, status: 'void', nameEnSnapshot: 'Saved item name' }),
    ],
  );
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['Invoice Summary', 'Invoice Lines']);
  const summary = workbook.getWorksheet('Invoice Summary')!;
  const details = workbook.getWorksheet('Invoice Lines')!;
  assert.ok(summary && details);
  assert.equal(summary.getCell(6, 1).value, 'Invoice number');
  assert.equal(summary.getCell(6, 9).value, 'Grand total');
  assert.equal(details.getCell(6, 5).value, 'Item name (EN)');
  assert.equal(details.getCell(6, 6).value, 'Item name (SI)');

  const firstSummary = summary.getRow(7);
  assert.equal(firstSummary.getCell(1).value, completed.invoiceNumber);
  assert.equal(firstSummary.getCell(2).value instanceof Date, true);
  assert.equal(firstSummary.getCell(5).value, 100);
  assert.equal(firstSummary.getCell(6).value, 10);
  assert.equal(firstSummary.getCell(7).value, 10);
  assert.equal(firstSummary.getCell(8).value, 5);
  assert.equal(firstSummary.getCell(9).value, 95);
  assert.equal(details.getRow(7).getCell(5).value, 'Snapshot English name '.repeat(8));
  assert.equal(details.getRow(7).getCell(6).value, 'සිංහල නම '.repeat(8));
  assert.equal(details.getRow(7).getCell(7).value, 2);
  assert.equal(details.getRow(7).getCell(8).value, 40);
  assert.equal(details.getRow(7).getCell(9).value, 80);
  assert.ok(details.getRow(7).height > 24);
  assert.equal(details.getRow(7).getCell(5).alignment.wrapText, true);

  const completedTotals = rowContaining(summary, 'Completed totals (voids excluded from revenue) — 1 invoices');
  const voidTotals = rowContaining(summary, 'Voided totals (historical only; not revenue) — 1 invoices');
  assert.ok(completedTotals && voidTotals);
  assert.equal(completedTotals.getCell(9).value, 95);
  assert.equal(voidTotals.getCell(9).value, 50);
  assert.equal(typeof completedTotals.getCell(9).value, 'number');
  assert.equal(typeof voidTotals.getCell(9).value, 'number');

  assert.equal(summary.views[0].state, 'frozen');
  assert.equal(details.views[0].ySplit, 6);
  assert.equal(summary.autoFilter, 'A6:I8');
  assert.equal(details.autoFilter, 'A6:I8');
  assert.equal(summary.pageSetup.printTitlesRow, '6:6');
  assert.equal(summary.pageSetup.orientation, 'landscape');
  assert.equal(summary.pageSetup.paperSize, 9);
  assert.equal(summary.getCell(5, 2).value instanceof Date, true);
  assert.equal(details.getCell(7, 6).font.name, 'Noto Sans Sinhala');
});

test('bulk workbook stores formula-like invoice and item text as literal values', async () => {
  const workbook = await loadWorkbook(
    [invoice({ invoiceNumber: '=1+1', customerName: '+SUM(1,1)' })],
    [line({
      invoiceNumber: '=1+1',
      skuSnapshot: '-SUM(1,1)',
      nameEnSnapshot: '@SUM(1,1)',
      nameSiSnapshot: '=SUM(1,1)',
    })],
  );
  const summary = workbook.getWorksheet('Invoice Summary')!;
  const lines = workbook.getWorksheet('Invoice Lines')!;
  const cells = [
    summary.getCell(7, 1),
    summary.getCell(7, 4),
    lines.getCell(7, 4),
    lines.getCell(7, 5),
    lines.getCell(7, 6),
  ];
  assert.deepEqual(cells.map((cell) => cell.value), [
    '=1+1', '+SUM(1,1)', '-SUM(1,1)', '@SUM(1,1)', '=SUM(1,1)',
  ]);
  assert.ok(cells.every((cell) => cell.type === ExcelJS.ValueType.String));
  assert.ok(cells.every((cell) => cell.formula === undefined));
});

test('empty bulk results create valid sheets with headers and zeroed status totals', async () => {
  const workbook = await loadWorkbook([], []);
  const summary = workbook.getWorksheet('Invoice Summary')!;
  const lines = workbook.getWorksheet('Invoice Lines')!;
  assert.equal(summary.getCell(6, 1).value, 'Invoice number');
  assert.equal(lines.getCell(6, 1).value, 'Invoice number');
  assert.equal(summary.getCell(7, 1).value, 'Status reconciliation');
  const completed = rowContaining(summary, 'Completed totals (voids excluded from revenue) — 0 invoices');
  const voided = rowContaining(summary, 'Voided totals (historical only; not revenue) — 0 invoices');
  assert.equal(completed?.getCell(9).value, 0);
  assert.equal(voided?.getCell(9).value, 0);
});

test('authentication and Other Invoice view permission guard a bulk-export route pipeline', async (t) => {
  const previousEvaluatorSetting = process.env.PERMISSION_EVALUATOR_ENABLED;
  delete process.env.PERMISSION_EVALUATOR_ENABLED;
  t.after(() => {
    if (previousEvaluatorSetting === undefined) delete process.env.PERMISSION_EVALUATOR_ENABLED;
    else process.env.PERMISSION_EVALUATOR_ENABLED = previousEvaluatorSetting;
  });

  let reqRole = 'viewer';
  const app = express();
  app.use(cookieParser());
  app.get(
    '/api/other-invoices/bulk-excel',
    createAuthenticate(async () => ({
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'mock-user',
        username: 'viewer',
        displayName: 'Viewer',
        isActive: true,
        role: { name: reqRole },
      },
    })),
    authorize('other-invoices:view'),
    validate(OtherInvoiceBulkExcelQuerySchema, 'query'),
    (_req, res) => res.status(200).json({ ok: true }),
  );
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected error' });
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/api/other-invoices/bulk-excel?from=2026-01-01&to=2026-01-31`;

  const unauthenticated = await fetch(url);
  assert.equal(unauthenticated.status, 401);
  const allowed = await fetch(url, { headers: { Cookie: 'session_token=mock' } });
  assert.equal(allowed.status, 200);
  reqRole = 'unprivileged';
  const forbidden = await fetch(url, { headers: { Cookie: 'session_token=mock' } });
  assert.equal(forbidden.status, 403);
  assert.equal(hasRolePermission('viewer', 'other-invoices:view'), true);
  assert.equal(hasRolePermission('unprivileged', 'other-invoices:view'), false);
});
