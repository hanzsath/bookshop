import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import {
  hasDiscount,
  invoiceTableHeaders,
  marketPriceDifference,
  resolveBankDetails,
  type OtherInvoiceDocumentData,
} from '../src/modules/other-invoices/document-data.js';
import {
  renderOtherInvoiceExcel,
} from '../src/modules/other-invoices/excel.js';
import {
  renderOtherInvoicePdf,
} from '../src/modules/other-invoices/pdf.js';
import {
  OtherInvoiceExcelExportQuerySchema,
  OtherInvoicePdfExportQuerySchema,
} from '../src/modules/other-invoices/export-rules.js';
import {
  mergeOtherInvoiceSettings,
  normalizeOtherInvoiceSettings,
  OtherInvoiceSettingsSchema,
} from '../src/modules/settings/routes.js';

const legacyBankDetails = '  Peoples Bank · Outlet Account · 123-456  ';

function documentData(
  overrides: Partial<OtherInvoiceDocumentData['invoice']> = {},
): OtherInvoiceDocumentData {
  return {
    invoice: {
      invoiceNumber: 'INV-TEST-0001',
      invoiceDate: new Date('2026-11-16T00:00:00.000Z'),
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
      businessBankAccountDetails: legacyBankDetails,
      businessBankBranch: null,
      items: [
        {
          skuSnapshot: 'SKU-A',
          nameEnSnapshot: 'Exercise Book',
          quantity: 2,
          unitSellingPrice: '40.00',
          lineTotal: '80.00',
          marketPriceSnapshot: '60.00',
        },
        {
          skuSnapshot: 'SKU-B',
          nameEnSnapshot: 'Blue Pen',
          quantity: 1,
          unitSellingPrice: '20.00',
          lineTotal: '20.00',
          marketPriceSnapshot: '40.00',
        },
      ],
      ...overrides,
    },
    bank: {
      bankName: null,
      accountHolderName: null,
      accountNumber: null,
      branch: null,
      legacyDetails: legacyBankDetails,
    },
    logo: null,
  };
}

test('legacy bank details round-trip unchanged while structured settings are added', () => {
  const parsed = OtherInvoiceSettingsSchema.parse({
    prefix: 'KE',
    salesPersonName: null,
    businessEmail: null,
    bankAccountDetails: legacyBankDetails,
    bankName: null,
    bankAccountHolderName: null,
    bankAccountNumber: null,
    bankBranch: null,
    businessPhone: null,
  });
  assert.equal(parsed.bankAccountDetails, legacyBankDetails);

  const merged = mergeOtherInvoiceSettings(
    { bankAccountDetails: legacyBankDetails, oldSetting: 'keep' },
    { bankName: 'People’s Bank', bankAccountHolderName: 'Bookshop Ltd' },
  );
  assert.equal(merged.bankAccountDetails, legacyBankDetails);
  assert.equal(merged.oldSetting, 'keep');
  assert.equal(merged.bankName, 'People’s Bank');
});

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

test('Other Invoice settings responses include nullable structured fields and preserve legacy text', () => {
  assert.deepEqual(normalizeOtherInvoiceSettings(undefined), {
    prefix: 'KE',
    salesPersonName: null,
    businessEmail: null,
    bankAccountDetails: null,
    bankName: null,
    bankAccountHolderName: null,
    bankAccountNumber: null,
    bankBranch: null,
    businessPhone: null,
  });
  const response = normalizeOtherInvoiceSettings({
    bankAccountDetails: legacyBankDetails,
    bankName: 'People’s Bank',
    bankAccountNumber: '0012345',
  });
  assert.equal(response.bankAccountDetails, legacyBankDetails);
  assert.equal(response.bankName, 'People’s Bank');
  assert.equal(response.bankAccountNumber, '0012345');
  assert.equal(response.bankBranch, null);
});

test('structured bank fields take precedence over the untouched legacy value', () => {
  const data = documentData();
  const bank = resolveBankDetails({
    bankAccountDetails: legacyBankDetails,
    bankName: 'People’s Bank',
    bankAccountHolderName: 'Bookshop Ltd',
    bankAccountNumber: '0012345',
    bankBranch: 'Colombo',
  }, data.invoice);

  assert.deepEqual(bank, {
    bankName: 'People’s Bank',
    accountHolderName: 'Bookshop Ltd',
    accountNumber: '0012345',
    branch: 'Colombo',
    legacyDetails: null,
  });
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

test('PDF export supports optional market prices, stored totals, logo, and multi-page invoices', async () => {
  const logoBuffer = await sharp(Buffer.from(
    '<svg width="48" height="32" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="32" fill="#164e8a"/></svg>',
  )).png().toBuffer();
  const lines = Array.from({ length: 90 }, (_, index) => ({
    skuSnapshot: `SKU-${String(index + 1).padStart(3, '0')}`,
    nameEnSnapshot: `Invoice item ${index + 1} with a longer descriptive name`,
    quantity: 2,
    unitSellingPrice: '40.00',
    lineTotal: '80.00',
    marketPriceSnapshot: '60.00',
  }));
  const data = documentData({ items: lines });
  data.logo = { buffer: logoBuffer, mimeType: 'image/png' };

  const withoutMarket = await renderOtherInvoicePdf(data, false);
  const withMarket = await renderOtherInvoicePdf(data, true);
  const pages = withoutMarket.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? [];
  assert.ok(withoutMarket.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.ok(pages.length > 1);
  assert.match(withoutMarket.toString('latin1'), /\/Subtype\s*\/Image/);
  assert.notDeepEqual(withMarket, withoutMarket);
  assert.equal(data.invoice.grandTotal, '95.00');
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
    sheet.eachRow((row) => {
      if (row.values.includes('Item Number')) {
        header = row.values.filter((value): value is string => typeof value === 'string');
      }
    });
    assert.deepEqual(header, invoiceTableHeaders(includeMarketPrice));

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
