import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  isOtherInvoiceStockUnavailable,
  willOtherInvoiceResultInNegativeStock,
} from '../src/pages/other-invoice-stock.ts';

const page = await readFile(fileURLToPath(new URL('../src/pages/OtherInvoiceCreatePage.tsx', import.meta.url)), 'utf8');

test('active stock values including zero and negatives remain selectable', () => {
  for (const quantity of [100, 10, 0, -10]) {
    assert.equal(isOtherInvoiceStockUnavailable(quantity), false);
  }
  assert.equal(isOtherInvoiceStockUnavailable(null), true);
  assert.match(page, /disabled=\{unavailable \|\| atLimit\}/);
  assert.match(page, /function addItem\(item: OtherInvoiceItemOption\)[\s\S]*?isOtherInvoiceStockUnavailable\(item\.stockQuantity\)/);
});

test('available quantities over stock warn but remain submit eligible', () => {
  for (const [stock, quantity, expected] of [
    [100, '20', false],
    [10, '15', true],
    [0, '10', true],
    [-10, '5', true],
  ]) {
    assert.equal(willOtherInvoiceResultInNegativeStock(stock, quantity), expected);
  }
  assert.match(page, /max=\{OTHER_INVOICE_MAX_ITEM_QUANTITY\}/);
  assert.doesNotMatch(page, /quantity > line\.item\.stockQuantity/);
  assert.match(page, /This invoice will result in negative stock\. You can continue creating the invoice\./);
  assert.match(page, /role="status"/);
  assert.match(page, /const canSubmit =[^;]*quantityError/);
});

test('missing inventory and invalid quantity input remain blocked without stock-based quantity caps', () => {
  assert.equal(willOtherInvoiceResultInNegativeStock(null, 10), false);
  assert.equal(willOtherInvoiceResultInNegativeStock(0, '1.5'), false);
  assert.equal(willOtherInvoiceResultInNegativeStock(0, '1000001'), false);
  assert.match(page, /if \(!Number\.isInteger\(quantity\) \|\| quantity < 1\)/);
  assert.match(page, /if \(isOtherInvoiceStockUnavailable\(line\.item\.stockQuantity\)\)/);
  assert.match(page, /if \(line\.inventoryRefreshError\)/);
});

test('catalogue presentation hides English names, prices, and all stock indicators', () => {
  const card = page.match(/<article key=\{item\.id\}[\s\S]*?<\/article>/)?.[0] ?? '';
  assert.ok(card);
  assert.match(card, /\{item\.sku\}/);
  assert.match(page, /const sinhalaName = item\.nameSi\?\.trim\(\) \|\| `SKU \$\{item\.sku\}`/);
  assert.doesNotMatch(card, /item\.nameEn|sellingPrice|stockQuantity|lowStockThreshold|Out of stock|Low stock/i);
  assert.match(page, /`\/other-invoices\/items\$\{suffix\}`/);
  assert.match(page, /const suffix = query \? `\?q=\$\{encodeURIComponent\(query\)\}` : ''/);
});

test('negative-stock warning stays compact and adjacent to the invoice summary', () => {
  const summary = page.slice(page.indexOf('className="other-invoice-summary-panel'), page.indexOf('className="other-invoice-business-details'));
  assert.match(summary, /other-invoice-negative-stock-warning/);
  assert.doesNotMatch(page.slice(page.indexOf('className="other-invoice-items-panel'), page.indexOf('className="other-invoice-summary-panel')), /other-invoice-negative-stock-warning/);
  assert.match(page, /role="status"/);
  assert.match(page, /This invoice will result in negative stock\. You can continue creating the invoice\./);
  assert.match(page, /selectedLines\.every\(\(line\) => !quantityError\(line\)\)/);
});

test('compact workspace retains customer inputs, billing controls, bank option, and exact-cent totals', () => {
  assert.match(page, /className="other-invoice-workspace"/);
  assert.match(page, /className="other-invoice-billing-panel"/);
  assert.match(page, /id="other-invoice-customer-name"/);
  assert.match(page, /id="other-invoice-customer-phone"/);
  assert.match(page, /id="other-outlet-address"/);
  assert.match(page, /id="other-invoice-date"/);
  assert.match(page, /id="other-invoice-discount"/);
  assert.match(page, /id="other-invoice-packing-charge"/);
  assert.match(page, /checked=\{includeBankDetails\}/);
  assert.match(page, /subtotalCents - discountAmountCents \+ safePackingCents/);
  assert.match(page, /BigInt\(quantity\)/);
  assert.match(page, /type="submit"[^>]*disabled=\{!canSubmit\}/);
  assert.match(page, /if \(submitting\) return/);
});

test('cart rows use SKU and Sinhala labels, editable bounded quantities, and explicit removal', () => {
  const cart = page.slice(page.indexOf('className="other-invoice-items-panel'), page.indexOf('className="other-invoice-summary-panel'));
  assert.match(cart, /\{line\.item\.sku\}/);
  assert.match(cart, /line\.item\.nameSi\?\.trim\(\)/);
  assert.match(cart, /quantity-\$\{line\.item\.id\}/);
  assert.match(cart, /max=\{OTHER_INVOICE_MAX_ITEM_QUANTITY\}/);
  assert.match(cart, /Math\.max\(1, currentQuantity - 1\)/);
  assert.match(cart, /Math\.min\(OTHER_INVOICE_MAX_ITEM_QUANTITY, currentQuantity \+ 1\)/);
  assert.match(cart, /onClick=\{\(\) => removeItem\(line\.item\.id\)\}/);
  assert.match(cart, /formatCents\(lineTotal\)/);
  assert.doesNotMatch(cart, /line\.item\.nameEn|stockQuantity|formatMoney\(|each/);
});

test('business identity is disclosed compactly and scoped styles support responsive reduced motion without animating totals', async () => {
  const css = await readFile(fileURLToPath(new URL('../src/pages/OtherInvoicesPages.css', import.meta.url)), 'utf8');
  assert.match(page, /<details className="other-invoice-business-details">/);
  assert.match(page, /<summary>\{config\?\.businessName \|\| 'Business identity'\}<\/summary>/);
  assert.match(css, /\.other-invoice-create-page/);
  assert.match(css, /@media \(min-width: 1024px\)[\s\S]*?\.other-invoice-workspace \{ grid-template-columns:/);
  assert.match(css, /@media \(max-width: 639px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /other-invoice-item-added/);
  assert.doesNotMatch(css, /other-invoice-total-update|other-invoice-row-enter/);
});
