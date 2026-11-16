import assert from 'node:assert/strict';
import test from 'node:test';
import PDFDocument from 'pdfkit';
import { BILL_PDF_STUDENT_SELECT } from '../src/modules/sales/bill-pdf.js';
import {
  BillPdfData,
  drawStudentSalesInvoice,
} from '../src/modules/sales/bill-pdf-layout.js';

function createInvoice(
  itemCount: number,
  options: { packingCharge?: number; status?: string; longNames?: boolean } = {},
): BillPdfData {
  const items = Array.from({ length: itemCount }, (_, index) => ({
    sku: `SKU-${String(index + 1).padStart(3, '0')}`,
    nameEn: options.longNames
      ? `Long item name ${index + 1} ${'with detailed description '.repeat(5)}`
      : `Export test item ${String(index + 1).padStart(3, '0')}`,
    quantity: index + 1,
    unitPrice: 12.5,
    lineTotal: (index + 1) * 12.5,
  }));
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const packingCharge = options.packingCharge ?? 0;

  return {
    business: {
      name: 'Bookshop Business',
      tagline: 'Books and stationery',
      address: '21 Main Street, Colombo',
      phone: '011 234 5678',
      email: 'billing@example.test',
    },
    saleNumber: 'INV-TEST-001',
    status: options.status ?? 'completed',
    companyName: 'Central School',
    companyCode: 'CENTRAL',
    issuedBy: 'Sales Clerk',
    issuedAt: new Date('2026-11-16T08:30:00.000Z'),
    student: {
      studentNumber: 'ST00125',
      barcode: '1000125001',
    },
    subtotal,
    packingCharge,
    grandTotal: subtotal + packingCharge,
    items,
  };
}

async function renderInvoice(data: BillPdfData) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 35, bottom: 18, left: 42, right: 42 },
    bufferPages: true,
    compress: false,
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const finished = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  const layout = drawStudentSalesInvoice(doc, data);
  doc.end();
  await finished;

  return {
    layout,
    pdf: Buffer.concat(chunks),
  };
}

function extractText(pdf: Buffer): string {
  const source = pdf.toString('latin1');
  const streams = [...source.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map((match) => match[1]);
  return streams
    .flatMap((stream) => [...stream.matchAll(/\[((?:[^\]]*))\]\s*TJ/g)]
      .map((match) => [...match[1].matchAll(/<([0-9A-Fa-f]+)>/g)]
        .map((part) => Buffer.from(part[1], 'hex').toString('latin1'))
        .join('')))
    .join(' ');
}

function assertRowsAreOrderedAndDoNotOverlap(
  data: BillPdfData,
  itemRows: Array<{ itemIndex: number; page: number; top: number; bottom: number }>,
  contentBottom: number,
) {
  assert.deepEqual(
    itemRows.map((row) => row.itemIndex),
    data.items.map((_, index) => index),
  );

  for (let index = 1; index < itemRows.length; index++) {
    const previous = itemRows[index - 1];
    const current = itemRows[index];
    if (previous.page === current.page) {
      assert.ok(previous.bottom <= current.top);
    }
  }
  assert.ok(itemRows.every((row) => row.bottom <= contentBottom));
}

test('one, five, and twenty-item invoices fit on a single page when rows are short', async () => {
  for (const count of [1, 5, 20]) {
    const data = createInvoice(count);
    const { layout, pdf } = await renderInvoice(data);

    assert.equal(layout.pageCount, 1, `${count} items should fit on one page`);
    assertRowsAreOrderedAndDoNotOverlap(data, layout.itemRows, layout.contentBottom);
    assert.equal(layout.totalsPage, 1);
    assert.equal(layout.thankYouPage, 1);
    assert.deepEqual(layout.footerPages, [1]);
    assert.deepEqual(layout.tableHeaderPages, [1]);
    assert.ok(pdf.length > 1000);
  }
});

test('forty and one hundred twenty items continue onto subsequent pages', async () => {
  for (const [count, minimumPages] of [[40, 2], [120, 3]] as const) {
    const data = createInvoice(count);
    const { layout, pdf } = await renderInvoice(data);
    const text = extractText(pdf);

    assert.ok(layout.pageCount >= minimumPages);
    assertRowsAreOrderedAndDoNotOverlap(data, layout.itemRows, layout.contentBottom);
    let previousItemPosition = -1;
    for (const item of data.items) {
      const position = text.indexOf(item.nameEn);
      assert.ok(position > previousItemPosition);
      assert.equal(text.split(item.nameEn).length - 1, 1);
      previousItemPosition = position;
    }
    assert.equal(text.split('Item Name').length - 1, layout.pageCount);
    for (let page = 1; page <= layout.pageCount; page++) {
      assert.ok(text.includes(`Page ${page} of ${layout.pageCount}`));
    }
    assert.ok(!text.includes('Student Name'));
    assert.deepEqual(layout.tableHeaderPages, Array.from(
      { length: layout.pageCount },
      (_, index) => index + 1,
    ));
    assert.deepEqual(layout.footerPages, Array.from(
      { length: layout.pageCount },
      (_, index) => index + 1,
    ));
  }
});

test('long item names wrap within a single row without overlapping adjacent rows', async () => {
  const data = createInvoice(5, { longNames: true });
  const { layout } = await renderInvoice(data);

  assertRowsAreOrderedAndDoNotOverlap(data, layout.itemRows, layout.contentBottom);
  assert.ok(layout.itemRows.some((row) => row.bottom - row.top > 30));
  assert.ok(layout.itemRows.every((row) => row.bottom <= layout.contentBottom));
});

test('totals follow the final item, stay together, and thank-you appears only once', async () => {
  const data = createInvoice(21, { packingCharge: 25 });
  const { layout, pdf } = await renderInvoice(data);
  const text = extractText(pdf);
  const finalItem = layout.itemRows.at(-1)!;

  assert.ok(layout.totalsPage > finalItem.page);
  assert.equal(layout.thankYouPage, layout.totalsPage);
  assert.ok(layout.totalsBottom < layout.thankYouTop);
  assert.ok(layout.thankYouTop < layout.contentBottom);
  assert.equal(text.split('Thank you for your purchase!').length - 1, 1);
  assert.ok(text.includes('Packing charge'));
  assert.ok(text.includes('GRAND TOTAL'));
});

test('zero packing charge is omitted and voided invoices are marked clearly', async () => {
  const data = createInvoice(1, { status: 'void' });
  const { pdf } = await renderInvoice(data);
  const text = extractText(pdf);

  assert.ok(text.includes('VOIDED INVOICE'));
  assert.ok(!text.includes('Packing charge'));
});

test('missing barcode uses a dash, and the query selects only student identifiers', async () => {
  const data = createInvoice(1);
  data.student.barcode = null;
  const { pdf } = await renderInvoice(data);
  const text = extractText(pdf);

  assert.ok(text.includes('Student Barcode'));
  assert.ok(text.includes(String.fromCharCode(0x97)));
  assert.deepEqual(
    Object.keys(BILL_PDF_STUDENT_SELECT).sort(),
    ['barcode', 'company', 'studentNumber'],
  );
  assert.deepEqual(
    Object.keys(BILL_PDF_STUDENT_SELECT.company.select).sort(),
    ['code', 'name'],
  );
});
