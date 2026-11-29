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

test('actual stock quantity, out-of-stock and low-stock indicators remain visible', () => {
  assert.match(page, /Out of stock · \$\{item\.stockQuantity \?\? '—'\} available/);
  assert.match(page, /Low stock · \$\{item\.stockQuantity\} available/);
  assert.match(page, /\$\{item\.stockQuantity\} available/);
});
