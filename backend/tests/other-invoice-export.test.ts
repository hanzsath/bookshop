import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import fontkit from 'fontkit';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  hasBankDetails,
  hasDiscount,
  invoiceTableHeaders,
  marketPriceDifference,
  snapshotBankDetails,
  type OtherInvoiceDocumentData,
} from '../src/modules/other-invoices/document-data.js';
import {
  renderOtherInvoiceExcel,
} from '../src/modules/other-invoices/excel.js';
import {
  renderOtherInvoicePdf,
  safeInvoiceNumber,
} from '../src/modules/other-invoices/pdf.js';
import {
  OtherInvoiceExcelExportQuerySchema,
  OtherInvoicePdfExportQuerySchema,
} from '../src/modules/other-invoices/export-rules.js';
import {
  normalizeOtherInvoiceSettings,
  OtherInvoiceSettingsSchema,
} from '../src/modules/settings/routes.js';

function documentData(
  overrides: Partial<OtherInvoiceDocumentData['invoice']> = {},
): OtherInvoiceDocumentData {
  return {
    invoice: {
      invoiceNumber: 'INV-TEST-0001',
      invoiceDate: new Date('2026-11-16T00:00:00.000Z'),
      status: 'completed',
      customerName: 'Central Outlet',
      outletAddress: 'Main Road',
      customerPhone: '0712345678',
      subtotal: '100.00',
      discountPercent: '10.00',
      discountAmount: '10.00',
      packingCharge: '5.00',
      grandTotal: '95.00',
      businessName: 'Bookshop Business',
      businessAddress: 'Business Road',
      businessPhone: '0111234567',
      businessEmail: 'business@example.com',
      items: [
        {
          skuSnapshot: 'SKU-A',
          nameEnSnapshot: 'Exercise Book',
          nameSiSnapshot: 'අභ්‍යාස පොත',
          quantity: 2,
          unitSellingPrice: '40.00',
          lineTotal: '80.00',
          marketPriceSnapshot: '60.00',
        },
        {
          skuSnapshot: 'SKU-B',
          nameEnSnapshot: 'Blue Pen',
          nameSiSnapshot: 'නිල් පෑන',
          quantity: 1,
          unitSellingPrice: '20.00',
          lineTotal: '20.00',
          marketPriceSnapshot: '40.00',
        },
      ],
      ...overrides,
    },
    bank: {
      bankName: 'People’s Bank',
      accountHolderName: 'Bookshop Ltd',
      accountNumber: '0012345',
      branch: 'Colombo',
    },
    logo: null,
  };
}

function getPdfPageText(pdf: Buffer): string[] {
  const source = pdf.toString('latin1');
  const pages = [...source.matchAll(
    /\/Type \/Page\r?\n\/Parent \d+ 0 R\r?\n\/MediaBox \[[^\]]+\]\r?\n\/Contents(?:\s+\[([^\]]+)\]|\s+(\d+) 0 R)/g,
  )];

  return pages.map((page) => {
    const ids = (page[1]?.match(/\d+ 0 R/g) ?? [page[2] ? `${page[2]} 0 R` : ''])
      .map((reference) => Number.parseInt(reference, 10));
    return ids.map((id) => {
      const objectOffset = source.indexOf(`${id} 0 obj`);
      const streamOffset = source.indexOf('stream\n', objectOffset);
      const endOffset = source.indexOf('endstream', streamOffset);
      assert.ok(objectOffset >= 0 && streamOffset >= 0 && endOffset >= 0);
      const start = streamOffset + 'stream\n'.length;
      const compressed = pdf.subarray(start, endOffset);
      const content = inflateSync(compressed);
      return [...content.toString('latin1').matchAll(/\[((?:.|\r|\n)*?)\]\s*TJ/g)]
        .map((text) => [...text[1].matchAll(/<([0-9a-f]+)>/gi)]
          .map((hex) => Buffer.from(hex[1], 'hex').toString('latin1'))
          .join(''))
        .join('\n');
    }).join('\n');
  });
}

test('Other Invoice settings validate partial structured updates without requiring legacy details', () => {
  const bankUpdate = OtherInvoiceSettingsSchema.parse({
    bankName: 'People’s Bank',
    bankAccountHolderName: 'Bookshop Ltd',
    bankAccountNumber: '0012345',
    bankBranch: 'Colombo',
    businessPhone: '0111234567',
  });
  assert.deepEqual(bankUpdate, {
    bankName: 'People’s Bank',
    bankAccountHolderName: 'Bookshop Ltd',
    bankAccountNumber: '0012345',
    bankBranch: 'Colombo',
    businessPhone: '0111234567',
  });
  assert.equal(OtherInvoiceSettingsSchema.safeParse({}).success, false);
  assert.equal(OtherInvoiceSettingsSchema.safeParse({
    businessEmail: 'not-an-email',
  }).success, false);
});

test('Other Invoice settings responses expose only supported settings with nullable bank fields', () => {
  assert.deepEqual(normalizeOtherInvoiceSettings(undefined), {
    prefix: 'KE',
    salesPersonName: null,
    businessEmail: null,
    bankName: null,
    bankAccountHolderName: null,
    bankAccountNumber: null,
    bankBranch: null,
    businessPhone: null,
  });
  const response = normalizeOtherInvoiceSettings({
    obsolete: 'not returned',
    bankName: 'People’s Bank',
    bankAccountNumber: '0012345',
  });
  assert.equal(response.bankName, 'People’s Bank');
  assert.equal(response.bankAccountNumber, '0012345');
  assert.equal(response.bankBranch, null);
  assert.equal('obsolete' in response, false);
});

test('bank snapshots normalize missing values and historical bank details stay invoice-scoped', () => {
  const bank = snapshotBankDetails({
    bankName: 'People’s Bank',
    bankAccountHolderName: 'Bookshop Ltd',
    bankAccountNumber: '0012345',
    bankBranch: 'Colombo',
  });

  assert.deepEqual(bank, {
    bankName: 'People’s Bank',
    accountHolderName: 'Bookshop Ltd',
    accountNumber: '0012345',
    branch: 'Colombo',
  });
  assert.deepEqual(snapshotBankDetails({
    bankName: '  ',
    bankAccountHolderName: null,
    bankAccountNumber: '',
    bankBranch: undefined,
  }), {
    bankName: null,
    accountHolderName: null,
    accountNumber: null,
    branch: null,
  });

  const historicalInvoice = documentData();
  historicalInvoice.bank = snapshotBankDetails({});
  assert.equal(hasBankDetails(historicalInvoice), false);
  assert.equal(hasBankDetails(documentData()), true);
});

test('export calculations respect discount, packing, and only calculate available market differences', () => {
  const data = documentData();
  assert.equal(hasDiscount(data), true);
  assert.equal(marketPriceDifference(data)?.toFixed(2), '60.00');
  assert.deepEqual(invoiceTableHeaders(false), [
    'Item Number',
    'Item Name EN',
    'Unit / Quantity',
    'Sale Price',
    'Net Amount',
  ]);
  assert.equal(invoiceTableHeaders(true).includes('Market Price'), true);

  const missingMarket = documentData({
    items: [
      ...data.invoice.items.slice(0, 1),
      { ...data.invoice.items[1], marketPriceSnapshot: null },
    ],
  });
  assert.equal(marketPriceDifference(missingMarket), null);
});

test('both export endpoints default Market Price off and validate the same option', () => {
  assert.equal(OtherInvoicePdfExportQuerySchema.parse({}).marketPrice, 'false');
  assert.equal(OtherInvoiceExcelExportQuerySchema.parse({}).marketPrice, 'false');
  assert.equal(OtherInvoicePdfExportQuerySchema.parse({
    marketPrice: 'true',
  }).marketPrice, 'true');
  assert.equal(OtherInvoiceExcelExportQuerySchema.safeParse({
    marketPrice: 'yes',
  }).success, false);
});

test('PDF filenames retain safe invoice characters and replace unsafe characters', () => {
  assert.equal(safeInvoiceNumber('INV-2026_0042'), 'INV-2026_0042');
  assert.equal(safeInvoiceNumber('INV/../2026 #1'), 'INV____2026__1');
});

test('PDF export supports optional market prices, stored totals, logo, and multi-page invoices', async () => {
  const logoBuffer = await sharp(Buffer.from(
    '<svg width="48" height="32" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="32" fill="#164e8a"/></svg>',
  )).png().toBuffer();
  const lines = Array.from({ length: 90 }, (_, index) => ({
    skuSnapshot: `SKU-${String(index + 1).padStart(3, '0')}`,
    nameEnSnapshot: `Invoice item ${index + 1} with a longer descriptive name`,
    nameSiSnapshot: `සිංහල විස්තරය ${index + 1}`,
    quantity: 2,
    unitSellingPrice: '40.00',
    lineTotal: '80.00',
    marketPriceSnapshot: '60.00',
  }));
  const data = documentData({ items: lines });
  data.logo = { buffer: logoBuffer, mimeType: 'image/png' };

  const withoutMarket = await renderOtherInvoicePdf(data, false);
  const withMarket = await renderOtherInvoicePdf(data, true);
  const pages = getPdfPageText(withoutMarket);
  assert.ok(withoutMarket.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.ok(pages.length > 1);
  assert.match(withoutMarket.toString('latin1'), /\/Subtype\s*\/Image/);
  assert.notDeepEqual(withMarket, withoutMarket);
  assert.equal(data.invoice.grandTotal, '95.00');
});

test('PDF embeds the licensed Sinhala font and Fontkit shapes Sinhala clusters', async () => {
  const fontPath = fileURLToPath(new URL(
    '../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf',
    import.meta.url,
  ));
  const font = fontkit.openSync(fontPath);
  const sample = 'පොත් සහ ලිපිද්‍රව්‍ය';
  const shaped = font.layout(sample);
  const unshaped = font.glyphsForString(sample);

  assert.equal(shaped.script, 'sinh');
  assert.ok(shaped.glyphs.length < unshaped.length, 'Sinhala combining sequences should be shaped');
  assert.ok(shaped.glyphs.every((glyph) => glyph.id !== 0), 'Sinhala glyphs should exist in the font');

  const data = documentData({
    items: [{
      skuSnapshot: 'SKU-SI',
      nameEnSnapshot: 'Books and stationery',
      nameSiSnapshot: sample,
      quantity: 1,
      unitSellingPrice: '95.00',
      lineTotal: '95.00',
      marketPriceSnapshot: null,
    }],
  });
  const pdf = await renderOtherInvoicePdf(data, false);
  const raw = pdf.toString('latin1');
  assert.ok(raw.includes('/FontFile2'), 'the Sinhala TrueType font should be embedded');
  assert.ok(raw.includes('/ToUnicode'), 'the embedded font should have a Unicode mapping');
  assert.ok(raw.includes('/MediaBox [0 0 595.28 841.89]'), 'the PDF should use A4 portrait dimensions');
  assert.equal(getPdfPageText(pdf).length, 1);
  assert.ok(!raw.includes('/Subtype /Image'), 'missing logo should not prevent PDF generation');
});

test('PDF paginates 200 bilingual lines and keeps the stored invoice totals', async () => {
  const lines = Array.from({ length: 200 }, (_, index) => ({
    skuSnapshot: `SKU-${String(index + 1).padStart(3, '0')}`,
    nameEnSnapshot: `Long English description for inventory item ${index + 1} with useful customer detail`,
    nameSiSnapshot: `මෙය ${index + 1} වන භාණ්ඩයේ දිගු සිංහල විස්තරයයි`,
    quantity: 2,
    unitSellingPrice: '40.00',
    lineTotal: '80.00',
    marketPriceSnapshot: null,
  }));
  const data = documentData({ items: lines });
  const pdf = await renderOtherInvoicePdf(data, false);
  const raw = pdf.toString('latin1');
  const pages = getPdfPageText(pdf);
  const pageCount = pages.length;

  assert.ok(pageCount > 1);
  assert.equal(data.invoice.grandTotal, '95.00');
  assert.ok(raw.includes('/FontFile2'));
  assert.ok(raw.includes('/ToUnicode'));
  assert.ok(pages.filter((text) => text.includes('Item name (EN / SI)')).length > 1);
  pages.forEach((text, index) => assert.ok(text.includes(`Page ${index + 1} of ${pageCount}`)));
});

test('PDF handles void status and absent optional customer and bank details', async () => {
  const data = documentData({
    status: 'void',
    customerName: null,
    outletAddress: null,
    customerPhone: null,
  });
  data.bank = {
    bankName: null,
    accountHolderName: null,
    accountNumber: null,
    branch: null,
  };
  const pdf = await renderOtherInvoicePdf(data, false);
  const text = getPdfPageText(pdf).join('\n');
  assert.ok(pdf.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.ok(text.includes('VOID'));
  assert.ok(!text.includes('BANK DETAILS'));
});

test('Excel export uses invoice structure, optional market column, logo, and saved grand total', async () => {
  const logoBuffer = await sharp(Buffer.from(
    '<svg width="48" height="32" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="32" fill="#164e8a"/></svg>',
  )).png().toBuffer();
  const data = documentData();
  data.logo = { buffer: logoBuffer, mimeType: 'image/png' };

  for (const includeMarketPrice of [false, true]) {
    const buffer = await renderOtherInvoiceExcel(data, includeMarketPrice);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.getWorksheet('Invoice');
    assert.ok(sheet);
    assert.equal(sheet.getImages().length, 1);

    let header: string[] = [];
    const textValues: string[] = [];
    sheet.eachRow((row) => {
      for (const value of row.values) {
        if (typeof value === 'string') textValues.push(value);
      }
      if (row.values.includes('Item Number')) {
        header = row.values.filter((value): value is string => typeof value === 'string');
      }
    });
    assert.deepEqual(header, invoiceTableHeaders(includeMarketPrice));
    assert.ok(textValues.includes('Bank Name: People’s Bank'));
    assert.ok(textValues.includes('Account Holder Name: Bookshop Ltd'));
    assert.ok(textValues.includes('Account Number: 0012345'));
    assert.ok(textValues.includes('Branch: Colombo'));

    let grandTotal: unknown;
    sheet.eachRow((row) => {
      if (row.values.includes('Grand Total')) {
        grandTotal = row.getCell(row.cellCount).value;
      }
    });
    assert.equal(grandTotal, 95);
    assert.equal(sheet.pageSetup.orientation, 'portrait');
    assert.equal(sheet.pageSetup.paperSize, 9);
  }
});

test('zero discount and packing are omitted from optional financial rows', async () => {
  const data = documentData({
    discountPercent: '0.00',
    discountAmount: '0.00',
    packingCharge: '0.00',
  });
  assert.equal(hasDiscount(data), false);

  const buffer = await renderOtherInvoiceExcel(data, false);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const values: string[] = [];
  workbook.getWorksheet('Invoice')?.eachRow((row) => {
    row.eachCell((cell) => {
      if (typeof cell.value === 'string') values.push(cell.value);
    });
  });
  assert.equal(values.some((value) => value.startsWith('Discount (')), false);
  assert.equal(values.includes('Packing Price'), false);
});
