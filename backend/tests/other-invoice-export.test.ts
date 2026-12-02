import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import fontkit from 'fontkit';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  hasBankDetails,
  hasRequiredBankDetails,
  invoiceBankDetailsSnapshot,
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
import { CreateOtherInvoiceSchema } from '../src/modules/other-invoices/routes.js';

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

function findRowByValue(worksheet: ExcelJS.Worksheet, value: unknown): ExcelJS.Row | undefined {
  let result: ExcelJS.Row | undefined;
  worksheet.eachRow((row) => {
    row.eachCell((cell) => {
      if (cell.value === value) result = row;
    });
  });
  return result;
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
      const content = inflateSync(pdf.subarray(start, endOffset)).toString('latin1');
      return [...content.matchAll(/\[((?:.|\r|\n)*?)\]\s*TJ/g)]
        .map((text) => [...text[1].matchAll(/<([0-9a-f]+)>/gi)]
          .map((part) => Buffer.from(part[1], 'hex').toString('latin1'))
          .join(''))
        .join('\n');
    }).join('\n');
  });
}

function getPdfPageContentStreams(pdf: Buffer): string[] {
  const source = pdf.toString('latin1');
  const pages = [...source.matchAll(
    /\/Type \/Page\r?\n\/Parent \d+ 0 R\r?\n\/MediaBox \[[^\]]+\]\r?\n\/Contents(?:\s+\[([^\]]+)\]|\s+(\d+) 0 R)/g,
  )];
  return pages.flatMap((page) => {
    const ids = (page[1]?.match(/\d+ 0 R/g) ?? [page[2] ? `${page[2]} 0 R` : ''])
      .map((reference) => Number.parseInt(reference, 10));
    return ids.map((id) => {
      const objectOffset = source.indexOf(`${id} 0 obj`);
      const streamOffset = source.indexOf('stream\n', objectOffset);
      const endOffset = source.indexOf('endstream', streamOffset);
      assert.ok(objectOffset >= 0 && streamOffset >= 0 && endOffset >= 0);
      return inflateSync(pdf.subarray(streamOffset + 'stream\n'.length, endOffset)).toString('latin1');
    });
  });
}

function getPdfToUnicodeMaps(pdf: Buffer): string[] {
  const source = pdf.toString('latin1');
  const maps: string[] = [];
  for (const reference of source.matchAll(/\/ToUnicode\s+(\d+)\s+0\s+R/g)) {
    const objectOffset = source.indexOf(`${reference[1]} 0 obj`);
    const streamOffset = source.indexOf('stream\n', objectOffset);
    const endOffset = source.indexOf('endstream', streamOffset);
    assert.ok(objectOffset >= 0 && streamOffset >= 0 && endOffset >= 0);
    const start = streamOffset + 'stream\n'.length;
    maps.push(inflateSync(pdf.subarray(start, endOffset)).toString('latin1'));
  }
  return maps;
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

test('new Other Invoice bank choice defaults off, validates booleans, and snapshots only when selected', () => {
  const request = {
    invoiceDate: '2026-11-25',
    items: [{ itemId: 'a31a5e5e-2eb7-4b8f-8bcb-0bd75b664ab8', quantity: 1 }],
  };
  assert.equal(CreateOtherInvoiceSchema.parse(request).includeBankDetails, false);
  assert.equal(CreateOtherInvoiceSchema.parse({ ...request, includeBankDetails: false }).includeBankDetails, false);
  assert.equal(CreateOtherInvoiceSchema.parse({ ...request, includeBankDetails: true }).includeBankDetails, true);
  assert.equal(CreateOtherInvoiceSchema.safeParse({ ...request, includeBankDetails: 'true' }).success, false);

  const settings = {
    bankName: 'People’s Bank',
    bankAccountHolderName: 'Bookshop Ltd',
    bankAccountNumber: '0012345',
    bankBranch: 'Colombo',
  };
  const omitted = invoiceBankDetailsSnapshot(settings, false);
  assert.deepEqual(omitted, { bankName: null, accountHolderName: null, accountNumber: null, branch: null });
  assert.equal(hasBankDetails({ ...documentData(), bank: omitted }), false);

  const included = invoiceBankDetailsSnapshot(settings, true);
  assert.equal(hasRequiredBankDetails(included), true);
  assert.equal(included.accountNumber, '0012345');
  assert.equal(hasBankDetails({ ...documentData(), bank: included }), true);
  assert.equal(hasRequiredBankDetails(invoiceBankDetailsSnapshot({ bankName: 'Bank' }, true)), false);
  assert.equal(hasBankDetails(documentData()), true, 'legacy invoices with saved bank fields remain printable');
});

test('export calculations respect discount, packing, and only calculate available market differences', () => {
  const data = documentData();
  assert.equal(hasDiscount(data), true);
  assert.equal(marketPriceDifference(data)?.toFixed(2), '60.00');
  assert.deepEqual(invoiceTableHeaders(false), [
    'SKU',
    'Item name (EN)',
    'Item name (SI)',
    'Quantity',
    'Unit selling price',
    'Line total',
  ]);
  assert.equal(invoiceTableHeaders(true).includes('Market price (comparison)'), true);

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

test('PDF branding preserves logo aspect ratio and larger header content paginates with one footer per page', async () => {
  const logoBuffer = await sharp(Buffer.from(
    '<svg width="48" height="32" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="32" fill="#164e8a"/></svg>',
  )).png().toBuffer();
  const lines = Array.from({ length: 34 }, (_, index) => ({
    skuSnapshot: `SKU-${String(index + 1).padStart(3, '0')}`,
    nameEnSnapshot: `Long English invoice item ${index + 1} with a full description that wraps to multiple lines`,
    nameSiSnapshot: `දිගු සිංහල භාණ්ඩ නාමය ${index + 1}`,
    quantity: 2,
    unitSellingPrice: '999999.99',
    lineTotal: '1999999.98',
    marketPriceSnapshot: null,
  }));
  const data = documentData({
    businessName: 'Synthetic Bookshop',
    businessAddress: `ව්‍යාපාරික ලිපිනය ${'Main Road Colombo '.repeat(12)}`,
    businessPhone: '0111234567',
    businessEmail: 'business@example.com',
    customerName: `Customer outlet ${'Long customer details '.repeat(5)}`,
    outletAddress: `Delivery address ${'Main Road '.repeat(10)}`,
    customerPhone: '0712345678',
    subtotal: '67999999.66',
    discountPercent: '10.00',
    discountAmount: '6799999.97',
    packingCharge: '500.00',
    grandTotal: '61200500.00',
    items: lines,
  });
  data.logo = { buffer: logoBuffer, mimeType: 'image/png' };
  const pdf = await renderOtherInvoicePdf(data, false);
  const pageTexts = getPdfPageText(pdf);
  const content = getPdfPageContentStreams(pdf).join('\n');
  const imageMatrix = content.match(/([\d.]+) 0 0 -([\d.]+) [\d.-]+ [\d.-]+ cm\s*\/(?:Im|I)\w*\s+Do/);

  assert.ok(imageMatrix, 'the logo should be placed with a bounded fit transform');
  const renderedAspect = Number(imageMatrix[1]) / Number(imageMatrix[2]);
  assert.ok(Math.abs(renderedAspect - (48 / 32)) < 0.002, 'the logo keeps its source aspect ratio');
  assert.ok(Math.abs(Number(imageMatrix[1]) - 110) < 0.02, 'the logo uses the enlarged 110 pt width bound');
  assert.ok(Number(imageMatrix[2]) <= 90, 'the logo remains within the 90 pt height bound');
  assert.ok(pageTexts.length > 1, 'long header and item text should paginate safely');
  pageTexts.forEach((text, index) => {
    assert.ok(text.trim().length > 0, `page ${index + 1} contains report content`);
    assert.ok(text.includes(`Page ${index + 1} of ${pageTexts.length}`));
  });
  pageTexts.slice(1).forEach((text, index) => {
    assert.ok(text.includes('SKU'), `continuation page ${index + 2} repeats the table headings`);
    assert.ok(text.includes('Item Name'));
    assert.ok(text.includes('Line total'));
  });
  assert.ok(pageTexts[0].includes('CUSTOMER / OUTLET'));
  assert.ok(pageTexts.some((text) => text.includes('Grand total')));
});

test('PDF applies the requested typography sizes and keeps signature labels in the reserved block', async () => {
  const pdf = await renderOtherInvoicePdf(documentData({
    businessName: 'Synthetic Bookshop',
    businessAddress: 'Main Road, Colombo',
    customerName: 'Customer Name',
    outletAddress: 'Customer Address',
    customerPhone: '0712345678',
    items: [{
      skuSnapshot: '001',
      nameEnSnapshot: 'Long item description that wraps safely inside its table column',
      nameSiSnapshot: 'දිගු සිංහල භාණ්ඩ නාමය',
      quantity: 1,
      unitSellingPrice: '100.00',
      lineTotal: '100.00',
      marketPriceSnapshot: null,
    }],
  }), false);
  const pages = getPdfPageText(pdf);
  const streams = getPdfPageContentStreams(pdf).join('\n');
  const raw = pdf.toString('latin1');

  assert.equal(pages.length, 1);
  assert.match(raw, /\/BaseFont \/Helvetica-Bold/, 'Latin business branding uses a proper bold face');
  assert.match(streams, /\/F\d+ 21\.5 Tf/, 'business name uses the requested size');
  assert.equal(
    [...streams.matchAll(/\/F\d+ 10 Tf/g)].length,
    5,
    'all five table headings use 10 pt',
  );
  assert.match(streams, /\/F\d+ 11\.2 Tf/, 'business address and item description use the requested size');
  assert.match(streams, /\/F\d+ 11 Tf/, 'customer name is one point larger');
  assert.match(streams, /\/F\d+ 10\.2 Tf/, 'customer details and subtotal use the requested size');
  assert.match(streams, /\/F\d+ 10\.3 Tf/, 'invoice details are one point larger');
  assert.match(streams, /\/F\d+ 13\.5 Tf/, 'grand total is 13.5 pt');
  assert.match(streams, /\/F\d+ 12 Tf/, 'signature labels are 12 pt');
  assert.match(streams, /\/F\d+ 9\.2 Tf/, 'discount typography remains unchanged');
  assert.match(streams, /\/F\d+ 9\.5 Tf/, 'bank typography remains unchanged');
  assert.ok(pages[0].includes('Signature'));
  assert.ok(pages[0].includes('Company Seal'));
  assert.ok(pages[0].includes('Page 1 of 1'));
});

test('PDF numeric item columns use 9.4 pt when they fit and retain large monetary values', async () => {
  const ordinary = await renderOtherInvoicePdf(documentData({
    items: [{
      skuSnapshot: '01',
      nameEnSnapshot: 'Pencil',
      nameSiSnapshot: 'පැන්සල',
      quantity: 2,
      unitSellingPrice: '100.00',
      lineTotal: '200.00',
      marketPriceSnapshot: null,
    }],
  }), false);
  const ordinaryStreams = getPdfPageContentStreams(ordinary).join('\n');
  assert.equal(
    [...ordinaryStreams.matchAll(/\/F\d+ 9\.4 Tf/g)].length,
    4,
    'SKU, quantity, unit price, and line total each use 9.4 pt',
  );

  const large = await renderOtherInvoicePdf(documentData({
    items: [{
      skuSnapshot: '02',
      nameEnSnapshot: 'Large value item',
      nameSiSnapshot: 'විශාල අගය',
      quantity: 1,
      unitSellingPrice: '9999999999.99',
      lineTotal: '9999999999.99',
      marketPriceSnapshot: null,
    }],
  }), false);
  const largePages = getPdfPageText(large);
  assert.equal(largePages.length, 1);
  assert.ok(getPdfPageContentStreams(large).some((stream) => stream.length > 0));
  const fontPath = fileURLToPath(new URL(
    '../assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf',
    import.meta.url,
  ));
  const font = fontkit.openSync(fontPath);
  const largeAmountWidth = font.layout('Rs. 9,999,999,999.99').advanceWidth / font.unitsPerEm * 6;
  assert.ok(largeAmountWidth < 72, 'large monetary values fit inside the unit-price cell at the existing minimum size');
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

test('PDF paginates long English item names and keeps Sinhala names out of PDF text maps', async () => {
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
  assert.ok(pages.filter((text) => text.includes('Item Name')).length > 1);
  assert.ok(pages.every((text) => !text.includes('— SUMMARY')));
  assert.doesNotMatch(
    getPdfToUnicodeMaps(pdf).join('\n'),
    /<0d[89a-f][0-9a-f]{2}>/i,
    'saved Sinhala item names should not be embedded in the PDF text maps',
  );
  pages.forEach((text, index) => assert.ok(text.includes(`Page ${index + 1} of ${pageCount}`)));
});

test('seven-item English-only PDF keeps stored totals together on page one', async () => {
  const items = [
    ['SKU-001', 'Blue Pen', '60.00'],
    ['SKU-002', 'Black Pen', '50.00'],
    ['SKU-003', 'Red Pen', '50.00'],
    ['SKU-004', 'Exercise Book', '200.00'],
    ['SKU-005', 'Drawing Book', '180.00'],
    ['SKU-006', 'Pencil Set', '160.00'],
    ['SKU-007', 'Writing Pad', '220.00'],
  ] as const;
  const data = documentData({
    invoiceNumber: 'INV-KE-0003',
    subtotal: '920.00',
    discountPercent: '15.00',
    discountAmount: '138.00',
    packingCharge: '0.00',
    grandTotal: '782.00',
    items: items.map(([skuSnapshot, nameEnSnapshot, lineTotal]) => ({
      skuSnapshot,
      nameEnSnapshot,
      nameSiSnapshot: 'මෙම සිංහල නම PDF එකේ නොපෙන්විය යුතුය',
      quantity: 1,
      unitSellingPrice: lineTotal,
      lineTotal,
      marketPriceSnapshot: null,
    })),
  });
  const pdf = await renderOtherInvoicePdf(data, false);
  const pages = getPdfPageText(pdf);
  const text = pages.join('\n');
  const unicodeMaps = getPdfToUnicodeMaps(pdf).join('\n');

  assert.equal(pages.length, 1, 'the seven-item reference invoice should fit on one page');
  assert.ok(text.includes('Item Name'));
  assert.ok(!text.includes('Item name (EN / SI)'));
  assert.ok(!text.includes('INV-KE-0003 — SUMMARY'));
  assert.ok(text.includes('Subtotal'));
  assert.ok(text.includes('920.00'));
  assert.ok(text.includes('Discount (15.00%)'));
  assert.ok(text.includes('138.00'));
  assert.ok(text.includes('- Rs. 138.00'), text);
  assert.ok(!text.includes(`"${String.fromCharCode(0x12)} Rs. 138.00`));
  assert.ok(text.includes('Grand total'));
  assert.ok(text.includes('782.00'));
  assert.ok(text.includes('Account number:'));
  assert.ok(text.includes('Account holder:'));
  assert.ok(text.includes('Bank name:'));
  assert.ok(text.includes('Bank branch:'));
  const bankFieldOrder = [
    text.indexOf('Account number:'),
    text.indexOf('Account holder:'),
    text.indexOf('Bank name:'),
    text.indexOf('Bank branch:'),
  ];
  assert.deepEqual(bankFieldOrder, [...bankFieldOrder].sort((left, right) => left - right));
  assert.doesNotMatch(unicodeMaps, /<0d[89a-f][0-9a-f]{2}>/i, 'Sinhala item glyphs should not be embedded in PDF text maps');
  assert.ok(text.includes('Signature'));
  assert.ok(text.includes('Company Seal'));
  assert.ok(text.includes('Page 1 of 1'));
  assert.equal(data.invoice.subtotal, '920.00');
  assert.equal(data.invoice.discountAmount, '138.00');
  assert.equal(data.invoice.grandTotal, '782.00');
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

    const headerRow = findRowByValue(sheet, 'SKU');
    assert.ok(headerRow);
    assert.deepEqual(
      headerRow.values.filter((value): value is string => typeof value === 'string'),
      invoiceTableHeaders(includeMarketPrice),
    );
    const line = sheet.getRow(headerRow.number + 1);
    assert.equal(line.getCell(2).value, 'Exercise Book');
    assert.equal(line.getCell(3).value, 'අභ්‍යාස පොත');
    assert.equal(line.getCell(3).font?.name, 'Noto Sans Sinhala');
    assert.equal(line.getCell(4).value, 2);
    assert.equal(line.getCell(includeMarketPrice ? 6 : 5).value, 40);
    assert.equal(line.getCell(includeMarketPrice ? 7 : 6).value, 80);

    const textValues: string[] = [];
    sheet.eachRow((row) => row.eachCell((cell) => {
      if (typeof cell.value === 'string') textValues.push(cell.value);
    }));
    assert.ok(textValues.includes('Bank Name: People’s Bank'));
    assert.ok(textValues.includes('Account Holder: Bookshop Ltd'));
    assert.ok(textValues.includes('Account Number: 0012345'));
    assert.ok(textValues.includes('Branch: Colombo'));
    assert.ok(textValues.includes('Market-price comparison only; this is not accounting profit.')
      === includeMarketPrice);

    let grandTotal: unknown;
    let subtotal: unknown;
    let discount: unknown;
    let packing: unknown;
    let marketDifference: unknown;
    sheet.eachRow((row) => {
      let isGrandTotal = false;
      let isSubtotal = false;
      let isDiscount = false;
      let isPacking = false;
      let isMarketDifference = false;
      row.eachCell((cell) => {
        if (cell.value === 'Grand total') isGrandTotal = true;
        if (cell.value === 'Subtotal') isSubtotal = true;
        if (typeof cell.value === 'string' && cell.value.startsWith('Discount (')) isDiscount = true;
        if (cell.value === 'Packing charge') isPacking = true;
        if (cell.value === 'Market price difference') isMarketDifference = true;
      });
      if (isGrandTotal) {
        grandTotal = row.getCell(row.cellCount).value;
      }
      if (isSubtotal) {
        subtotal = row.getCell(row.cellCount).value;
      }
      if (isDiscount) discount = row.getCell(row.cellCount).value;
      if (isPacking) packing = row.getCell(row.cellCount).value;
      if (isMarketDifference) marketDifference = row.getCell(row.cellCount).value;
    });
    assert.equal(subtotal, 100);
    assert.equal(discount, -10);
    assert.equal(packing, 5);
    assert.equal(typeof subtotal, 'number');
    assert.equal(typeof discount, 'number');
    assert.equal(typeof packing, 'number');
    assert.equal(typeof grandTotal, 'number');
    assert.equal(grandTotal, 95);
    assert.equal(marketDifference, includeMarketPrice ? 60 : undefined);
    if (includeMarketPrice) assert.equal(typeof marketDifference, 'number');
    let dateCell: ExcelJS.Cell | undefined;
    sheet.eachRow((row) => row.eachCell((cell) => {
      if (cell.value instanceof Date) dateCell = cell;
    }));
    assert.ok(dateCell);
    assert.equal(dateCell.value?.getTime(), data.invoice.invoiceDate.getTime());
    assert.equal(dateCell.numFmt, 'dd mmm yyyy');
    assert.equal(sheet.pageSetup.orientation, 'portrait');
    assert.equal(sheet.pageSetup.paperSize, 9);
    assert.equal(sheet.pageSetup.fitToWidth, 1);
    assert.equal(sheet.pageSetup.fitToHeight, 0);
    assert.equal(sheet.views[0].state, 'frozen');
    assert.ok(sheet.views[0].ySplit > headerRow.number - 1);
    assert.equal(
      sheet.autoFilter,
      `A${headerRow.number}:${sheet.getColumn(invoiceTableHeaders(includeMarketPrice).length).letter}${headerRow.number + data.invoice.items.length}`,
    );
    assert.equal(sheet.pageSetup.printTitlesRow, `${headerRow.number}:${headerRow.number}`);
    assert.match(sheet.pageSetup.printArea, /^A1:/);
    assert.match(sheet.headerFooter.oddFooter, /Page &P of &N/);
  }
});

test('Excel keeps formula-like user text literal and creates printable long invoices', async () => {
  const lines = Array.from({ length: 120 }, (_, index) => ({
    skuSnapshot: index === 0 ? '=2+2' : `SKU-${index}`,
    nameEnSnapshot: index === 0 ? '+SUM(1,1)' : `Long English description for item ${index} with useful details `.repeat(2),
    nameSiSnapshot: index === 0 ? '-@SUM(1,1)' : `දිගු සිංහල විස්තරය ${index} `.repeat(3),
    quantity: 2,
    unitSellingPrice: '40.00',
    lineTotal: '80.00',
    marketPriceSnapshot: null,
  }));
  const data = documentData({ items: lines, customerName: '@SUM(1,1)' });
  data.logo = null;
  data.bank = { bankName: null, accountHolderName: null, accountNumber: null, branch: null };
  const buffer = await renderOtherInvoiceExcel(data, false);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet('Invoice');
  assert.ok(sheet);
  assert.equal(sheet.getImages().length, 0);

  const headerRow = findRowByValue(sheet, 'SKU');
  assert.ok(headerRow);
  const row = sheet.getRow(headerRow.number + 1);
  for (const [column, literal] of [
    [1, '=2+2'],
    [2, '+SUM(1,1)'],
    [3, '-@SUM(1,1)'],
  ] as const) {
    const cell = row.getCell(column);
    assert.equal(cell.value, literal);
    assert.equal(cell.type, ExcelJS.ValueType.String);
    assert.equal(cell.formula, undefined);
  }
  let outletCell: ExcelJS.Cell | undefined;
  sheet.eachRow((candidate) => candidate.eachCell((cell) => {
    if (cell.value === 'Outlet Name: @SUM(1,1)') outletCell = cell;
  }));
  assert.ok(outletCell);
  assert.notEqual(outletCell.type, ExcelJS.ValueType.Formula);
  assert.ok(sheet.getRow(headerRow.number + 1).height >= 30);
  assert.ok(sheet.getRow(headerRow.number + 2).height > 30);
  assert.ok(sheet.getRow(headerRow.number + 120).height > 30);
  assert.ok(sheet.pageSetup.printArea.endsWith(`F${sheet.rowCount}`));
  assert.equal(sheet.pageSetup.printTitlesRow, `${headerRow.number}:${headerRow.number}`);
  assert.equal(sheet.autoFilter, `A${headerRow.number}:F${headerRow.number + 120}`);
  assert.equal(sheet.views[0].ySplit, headerRow.number);
  assert.equal(findRowByValue(sheet, 'BANK DETAILS'), undefined);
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
