import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import { finished } from 'node:stream/promises';
import {
  assertHandOverFinancialAccess,
  assertHandOverSize,
  buildHandOverReport,
  handOverFilename,
  handOverItemLabel,
  sortHandOverItemsBySku,
  handOverQuantityQuery,
  handOverSalesCountQuery,
  handOverStudentQuery,
  handOverTotalRow,
  HandOverInputSchema,
} from '../src/modules/exports/hand-over-items.js';
import {
  writeHandOverWorkbook,
} from '../src/modules/exports/hand-over-items-workbook.js';
import { createHandOverDownloadHandler } from '../src/modules/exports/hand-over-items-download.js';
import { validate } from '../src/middleware/validate.js';
import express from 'express';
import { createServer } from 'node:http';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const penId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const bookId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const input = HandOverInputSchema.parse({ companyId, selectedItemIds: [penId, bookId], language: 'en' });

function fixture() {
  return buildHandOverReport({
    items: [
      { id: penId, sku: 'P-1', nameEn: 'Pencil', nameSi: 'පැන්සල' },
      { id: bookId, sku: 'B-1', nameEn: '80 Page Book', nameSi: null },
    ],
    students: [
      { id: 'student10', studentNumber: '010', barcode: '00010', amountWithPacking: 1850 },
      { id: 'student2', studentNumber: '002', barcode: null, amountWithPacking: 2450 },
      { id: 'student1', studentNumber: '1', barcode: '00001', amountWithPacking: 850 },
    ],
    quantities: [
      { studentId: 'student10', itemId: bookId, quantity: 2 },
      { studentId: 'student10', itemId: bookId, quantity: 1 },
      { studentId: 'student2', itemId: penId, quantity: 5 },
      { studentId: 'student1', itemId: bookId, quantity: 4 },
    ],
  });
}

test('input accepts only company, selected items, and language with bounded unique IDs', () => {
  assert.equal(input.language, 'en');
  assert.equal(HandOverInputSchema.safeParse({ ...input, total: 99 }).success, false);
  assert.equal(HandOverInputSchema.safeParse({ ...input, selectedItemIds: [penId, penId] }).success, false);
  assert.equal(HandOverInputSchema.safeParse({ ...input, selectedItemIds: [] }).success, false);
});

test('English and Sinhala headers use selected names with English fallback', () => {
  const report = fixture();
  assert.deepEqual(report.items.map((item) => item.sku), ['B-1', 'P-1']);
  assert.equal(handOverItemLabel(report.items[1], 'en'), 'Pencil');
  assert.equal(handOverItemLabel(report.items[1], 'si'), 'පැන්සල');
  assert.equal(handOverItemLabel(report.items[0], 'si'), '80 Page Book');
});

test('natural SKU ordering handles numeric, alphanumeric, leading-zero, duplicate, and missing values deterministically', () => {
  const items = [
    { id: 'z', sku: null, nameEn: 'Missing Z' },
    { id: 'a10', sku: 'A10', nameEn: 'A10' },
    { id: 'zero1', sku: '01', nameEn: 'Zero one' },
    { id: 'a2', sku: 'A2', nameEn: 'A2' },
    { id: 'n100', sku: '100', nameEn: '100' },
    { id: 'n10', sku: '10', nameEn: '10' },
    { id: 'a1', sku: 'A1', nameEn: 'A1' },
    { id: 'zero2', sku: '02', nameEn: 'Zero two' },
    { id: 'n2', sku: '02', nameEn: '02 duplicate' },
    { id: 'missing-a', sku: '', nameEn: 'Missing A' },
  ];
  assert.deepEqual(sortHandOverItemsBySku(items).map((item) => item.id), [
    'zero1', 'n2', 'zero2', 'n10', 'n100', 'a1', 'a2', 'a10', 'missing-a', 'z',
  ]);
});

test('groups unique students, combines bill quantities, sums saved amounts and sorts naturally', () => {
  const report = fixture();
  assert.deepEqual(report.rows.map((row) => [row.studentNumber, row.barcode]), [
    ['1', '00001'], ['002', null], ['010', '00010'],
  ]);
  assert.equal(report.rows[2].quantities[bookId], 3);
  assert.equal(report.rows[2].quantities[penId], 0);
  assert.equal(report.rows[0].amountWithPacking, 850);
  assert.deepEqual(report.totals, { studentCount: 3, quantities: { [penId]: 5, [bookId]: 7 } });
  assert.deepEqual(handOverTotalRow(report), ['TOTAL', '3 Students', null, 7, 5]);
  assert.equal(report.rows.some((row) => row.amountWithPacking === 5150), false);
});

test('students with no selected item lines remain in the report with zero quantities and empty reports total zero', () => {
  const report = buildHandOverReport({
    students: [{ id: 's', studentNumber: '3', barcode: null, amountWithPacking: 125 }],
    items: [{ id: penId, sku: 'P-1', nameEn: 'Pencil', nameSi: null }],
    quantities: [],
  });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].quantities[penId], 0);
  assert.deepEqual(handOverTotalRow(report), ['TOTAL', '1 Students', null, 0]);

  const empty = buildHandOverReport({ students: [], items: [{ id: penId, sku: 'P-1', nameEn: 'Pencil', nameSi: null }], quantities: [] });
  assert.deepEqual(handOverTotalRow(empty), ['TOTAL', '0 Students', null, 0]);
});

test('queries restrict to completed sales, use saved grand totals, group by stable IDs and parameterize filters', () => {
  const studentQuery = handOverStudentQuery(companyId);
  const saleCountQuery = handOverSalesCountQuery(companyId);
  const quantityQuery = handOverQuantityQuery(companyId, [penId, bookId]);
  assert.match(saleCountQuery.sql, /s\.status = 'completed'/);
  assert.match(saleCountQuery.sql, /LIMIT/);
  assert.ok(saleCountQuery.values.includes(companyId));
  assert.match(studentQuery.sql, /s\.status = 'completed'/);
  assert.match(studentQuery.sql, /SUM\(s\.grand_total\)/);
  assert.match(studentQuery.sql, /st\.company_id/);
  assert.match(studentQuery.sql, /GROUP BY st\.id/);
  assert.match(studentQuery.sql, /st\.student_number::numeric/);
  assert.match(studentQuery.sql, /LIMIT/);
  assert.match(quantityQuery.sql, /s\.status = 'completed'/);
  assert.match(quantityQuery.sql, /SUM\(si\.quantity\)/);
  assert.match(quantityQuery.sql, /GROUP BY s\.student_id, si\.item_id/);
  assert.match(quantityQuery.sql, /st\.company_id/);
  assert.ok(quantityQuery.values.includes(companyId));
  assert.ok(quantityQuery.values.includes(penId));
  assert.ok(quantityQuery.values.includes(bookId));
});

test('finance permission is mandatory and report-size limits fail instead of truncating', () => {
  assert.throws(() => assertHandOverFinancialAccess(false), { status: 403 });
  assert.doesNotThrow(() => assertHandOverFinancialAccess(true));
  assert.doesNotThrow(() => assertHandOverSize(100, 20));
  assert.throws(() => assertHandOverSize(20_001, 1), { status: 413 });
  assert.throws(() => assertHandOverSize(5_000, 250), { status: 413 });
});

test('filename keeps safe Unicode company text and uses the Asia/Colombo report date', () => {
  assert.equal(handOverFilename('සිංහල / Enterprise', new Date('2026-11-24T19:00:00.000Z')),
    'Hand_Over_Items_සිංහල_Enterprise_2026-11-25.xlsx');
});

test('production streaming workbook writer readback verifies values, layout, text IDs, and totals', async () => {
  const report = fixture();
  const chunks: Buffer[] = [];
  const output = new PassThrough();
  output.on('data', (chunk: Buffer) => chunks.push(chunk));
  const outputDone = finished(output);
  await writeHandOverWorkbook(output, input, report, 'Synthetic Bookshop', 'Alpha Company');
  await outputDone;
  const bytes = Buffer.concat(chunks);
  const readBack = new ExcelJS.Workbook();
  await readBack.xlsx.load(bytes);
  const result = readBack.getWorksheet('Hand Over Items')!;
  assert.equal(readBack.worksheets.length, 1);
  assert.equal(result.getCell('A1').value, 'Synthetic Bookshop');
  assert.equal(result.getCell('A2').value, 'HAND OVER ITEMS');
  assert.equal(result.getCell('A3').value, 'Company: Alpha Company');
  assert.deepEqual(result.getRow(5).values.slice(1), ['Student Number', 'Barcode', 'Amount with Packing', '80 Page Book', 'Pencil']);
  assert.equal(result.getCell('A6').value, '1');
  assert.equal(result.getCell('A6').type, ExcelJS.ValueType.String);
  assert.equal(result.getCell('B7').value, '—');
  assert.equal(result.getCell('B8').value, '00010');
  assert.equal(result.getCell('C6').value, 850);
  assert.equal(result.getCell('E6').value, null, 'missing item quantities are blank Excel cells');
  assert.equal(result.getCell('E6').type, ExcelJS.ValueType.Null);
  assert.equal(result.getCell('E6').formula, undefined);
  assert.equal(result.getCell('D6').value, 4, 'purchased quantities remain numeric');
  assert.equal(result.getCell('D6').type, ExcelJS.ValueType.Number);
  assert.equal(result.getCell('D7').value, null, 'zero item quantities are blank Excel cells');
  assert.equal(result.getCell('D7').type, ExcelJS.ValueType.Null);
  assert.equal(result.getCell('E8').value, null);
  assert.equal(result.getCell('A7').value, '002');
  assert.equal(result.getCell('C7').value, 2450);
  assert.equal(result.getCell('E6').numFmt, '#,##0;(#,##0);0');
  assert.equal(result.getCell('A9').value, 'TOTAL');
  assert.equal(result.getCell('B9').value, '3 Students');
  assert.equal(result.getCell('C9').value, null);
  assert.equal(result.getCell('D9').value, 7);
  assert.equal(result.getCell('E9').value, 5);
  assert.equal(result.getCell('A1').font.name, 'Calibri');
  assert.equal(result.getCell('A1').font.size, 18);
  assert.equal(result.getCell('A1').font.bold, true);
  assert.equal(result.getCell('A1').font.color?.argb, 'FF000000');
  assert.equal(result.getCell('A2').font.size, 15);
  assert.equal(result.getCell('A3').font.size, 11);
  assert.equal(result.getCell('A1').fill.fgColor?.argb, 'FFFFFFFF');
  assert.equal(result.getCell('A5').font.size, 12);
  assert.equal(result.getCell('A5').font.bold, true);
  assert.equal(result.getCell('A5').font.color?.argb, 'FF000000');
  assert.equal(result.getCell('A5').alignment.horizontal, 'center');
  assert.equal(result.getCell('A5').alignment.vertical, 'middle');
  assert.equal(result.getCell('A5').alignment.wrapText, true);
  assert.ok((result.getRow(5).height ?? 0) >= 42);
  assert.equal(result.getCell('A6').font.size, 11);
  assert.equal(result.getCell('A6').font.color?.argb, 'FF000000');
  assert.equal(result.getCell('A6').fill.fgColor?.argb, 'FFFFFFFF');
  assert.equal(result.getCell('A6').alignment.horizontal, 'center');
  assert.equal(result.getCell('C6').alignment.horizontal, 'right');
  assert.equal(result.getCell('D6').alignment.horizontal, 'center');
  assert.equal(result.getCell('A9').font.size, 12);
  assert.equal(result.getCell('A9').font.bold, true);
  assert.equal(result.getCell('A9').fill.fgColor?.argb, 'FFFFFFFF');
  for (let row = 5; row <= 9; row += 1) {
    for (let column = 1; column <= 5; column += 1) {
      const cell = result.getCell(row, column);
      assert.equal(cell.fill.fgColor?.argb, 'FFFFFFFF', `cell ${row},${column} has a white background`);
      assert.equal(cell.font.color?.argb, 'FF000000', `cell ${row},${column} has black text`);
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        assert.equal(cell.border[side]?.color?.argb, 'FF000000', `cell ${row},${column} ${side} border is black`);
        const expectedStyle = row === 5 ? 'medium' : row === 9 && side === 'top' ? 'medium' : 'thin';
        assert.equal(cell.border[side]?.style, expectedStyle, `cell ${row},${column} ${side} border width`);
      }
    }
  }
  assert.equal(result.getCell('F5').font, undefined, 'header styling stops at the selected report columns');
  assert.equal(result.getCell('F5').fill, undefined);
  assert.equal(result.getCell('F5').border, undefined);
  assert.equal(result.properties.tabColor, undefined);
  assert.equal(result.getColumn(4).width, 16);
  assert.equal(result.views[0].ySplit, 5);
  assert.equal(result.views[0].xSplit, 3);
  assert.ok(result.autoFilter);
  assert.equal(result.pageSetup.orientation, 'landscape');
  assert.equal(result.pageSetup.fitToWidth, 1);
  assert.equal(result.pageSetup.fitToHeight, 0);
});

test('long selected item headers wrap and receive enough row height without styling unused columns', async () => {
  const report = fixture();
  report.items[0].nameEn = 'A selected item with a deliberately long descriptive name that spans several lines';
  const chunks: Buffer[] = [];
  const output = new PassThrough();
  output.on('data', (chunk: Buffer) => chunks.push(chunk));
  const outputDone = finished(output);
  await writeHandOverWorkbook(output, input, report, 'Synthetic Bookshop', 'Alpha Company');
  await outputDone;
  const readBack = new ExcelJS.Workbook();
  await readBack.xlsx.load(Buffer.concat(chunks));
  const result = readBack.getWorksheet('Hand Over Items')!;
  assert.equal(result.getCell('D5').value, 'A selected item with a deliberately long descriptive name that spans several lines');
  assert.equal(result.getCell('D5').alignment.wrapText, true);
  assert.ok((result.getRow(5).height ?? 0) > 42);
  assert.equal(result.getCell('F5').fill, undefined);
});

test('Sinhala workbook header is Unicode and falls back to English for missing names', async () => {
  const report = fixture();
  const sinhalaInput = HandOverInputSchema.parse({ ...input, language: 'si' });
  const chunks: Buffer[] = [];
  const output = new PassThrough();
  output.on('data', (chunk: Buffer) => chunks.push(chunk));
  const outputDone = finished(output);
  await writeHandOverWorkbook(output, sinhalaInput, report, 'Synthetic Bookshop', 'Alpha Company');
  await outputDone;
  const bytes = Buffer.concat(chunks);
  const readBack = new ExcelJS.Workbook();
  await readBack.xlsx.load(bytes);
  assert.equal(readBack.getWorksheet('Hand Over Items')!.getCell('D5').value, '80 Page Book');
  assert.equal(readBack.getWorksheet('Hand Over Items')!.getCell('E5').value, 'පැන්සල');
});

async function serveHandOverDownload(
  writeWorkbook?: typeof writeHandOverWorkbook,
  captureError?: (error: Error & { diagnosticStage?: string; diagnosticRequestId?: string }) => void,
) {
  const app = express();
  app.use(express.json());
  app.post(
    '/api/exports/hand-over-items/download',
    (req, _res, next) => { (req as express.Request & { user?: unknown }).user = { id: 'test-admin', role: 'admin' }; next(); },
    validate(HandOverInputSchema),
    createHandOverDownloadHandler({
      loadCompanyContext: async (_req, requestedCompanyId) => {
        assert.equal(requestedCompanyId, companyId);
        return { company: { id: companyId, code: 'ALPHA', name: 'Alpha Company' }, canViewFinance: true };
      },
      loadSnapshot: async (requestedInput) => {
        assert.equal(requestedInput.companyId, companyId);
        return { report: fixture(), businessName: 'Synthetic Bookshop' };
      },
      ...(writeWorkbook ? { writeWorkbook } : {}),
    }),
  );
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof Error) captureError?.(error as Error & { diagnosticStage?: string; diagnosticRequestId?: string });
    res.status(500).json({ error: 'Internal server error' });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');
  return {
    url: `http://127.0.0.1:${address.port}/api/exports/hand-over-items/download`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

test('HTTP download endpoint streams a valid Excel file with expected headers and canonical columns', async () => {
  const server = await serveHandOverDownload();
  try {
    const response = await fetch(server.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyId, selectedItemIds: [penId, bookId], language: 'en' }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.match(response.headers.get('content-disposition') || '', /Hand_Over_Items_Alpha_Company_\d{4}-\d{2}-\d{2}\.xlsx/);
    assert.equal(response.headers.get('cache-control'), 'no-store, private');
    assert.match(response.headers.get('x-request-id') || '', /^[\da-f-]{36}$/i);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await response.arrayBuffer()));
    const sheet = workbook.getWorksheet('Hand Over Items')!;
    assert.equal(workbook.worksheets.length, 1);
    assert.deepEqual(sheet.getRow(5).values.slice(1), ['Student Number', 'Barcode', 'Amount with Packing', '80 Page Book', 'Pencil']);
    assert.equal(sheet.getCell('B7').value, '—');
    assert.equal(sheet.getCell('D9').value, 7);
    assert.equal(sheet.getCell('E9').value, 5);
    assert.equal(sheet.getCell('C9').value, null);
    assert.equal(sheet.views[0].xSplit, 3);
  } finally {
    await server.close();
  }
});

test('HTTP download hides workbook-generation errors and forwards safe diagnostic context', async () => {
  let failure: (Error & { diagnosticStage?: string; diagnosticRequestId?: string }) | undefined;
  const server = await serveHandOverDownload(
    async () => { throw new Error('workbook writer failed for "private-student-value"'); },
    (error) => { failure = error; },
  );
  try {
    const response = await fetch(server.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyId, selectedItemIds: [penId], language: 'en' }),
    });
    const body = await response.json();
    assert.equal(response.status, 500);
    assert.deepEqual(body, { error: 'Internal server error' });
    assert.equal(String(body.error).includes('private-student-value'), false);
    assert.ok(failure);
    assert.equal(failure.diagnosticStage, 'workbook generation');
    assert.equal(failure.diagnosticRequestId, response.headers.get('x-request-id'));
    assert.equal(JSON.stringify(body).includes('private-student-value'), false);
  } finally {
    await server.close();
  }
});

