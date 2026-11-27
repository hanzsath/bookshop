import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const page = await read('../src/pages/SaleEditPage.tsx');
const css = await read('../src/pages/SaleEditPage.css');

test('Sale Edit keeps its existing access, void, loading, and success states', () => {
  assert.match(page, /if \(!sale\.canEdit\) return <Navigate to=\{`\/sales\/\$\{sale\.id\}`} replace \/>/);
  assert.match(page, /if \(sale\.status === 'void'\)/);
  assert.match(page, /Voided sales cannot be edited\./);
  assert.match(page, /if \(companyLoading \|\| loading\)/);
  assert.match(page, /role="status" aria-live="polite"/);
  assert.match(page, /Unable to load the sale/);
});

test('student identity, notes, item, quantity, unit price, and packing fields retain their current boundaries', () => {
  for (const field of [
    'sale-edit-student-number', 'sale-edit-barcode', 'sale-edit-full-name',
    'sale-edit-notes', 'sale-edit-packing',
  ]) assert.ok(page.includes(`id="${field}"`), `Expected existing field ${field}`);
  assert.match(page, /id=\{`sale-edit-item-\$\{index\}`\}/);
  assert.match(page, /id=\{`sale-edit-quantity-\$\{index\}`\}/);
  assert.match(page, /id=\{`sale-edit-price-\$\{index\}`\}/);
  assert.match(page, /These values update the Student record for all related sales\./);
  assert.doesNotMatch(page, /id="sale-edit-company/);
});

test('saved historical prices initialize unchanged and selecting another item uses the existing catalogue price', () => {
  assert.match(page, /unitPrice:\s*String\(Number\(line\.unitPrice \|\| 0\)\)/);
  assert.match(page, /unitPrice: itemMap\.get\(e\.target\.value\)\?\.sellingPrice \?\? '0'/);
  assert.match(page, /option\?\.inventory\?\.quantity \?\? 0/);
  assert.match(page, /Stock: \$\{available\}/);
});

test('sale-edit summary and packing controls retain current calculations and validation helpers', async () => {
  const validation = await read('../src/lib/sale-edit-validation.ts');
  assert.match(page, /const subtotal = useMemo\(/);
  assert.match(page, /return sum \+ quantity \* unitPrice/);
  assert.match(page, /const grandTotal = useMemo\(\(\) => subtotal \+ Number\(packingCharge \|\| 0\)/);
  assert.match(page, /validateSaleEditForm\(/);
  assert.match(validation, /Number\.isSafeInteger\(line\.quantity\)/);
  assert.match(validation, /validMoney\(line\.unitPrice\)/);
  assert.match(validation, /packingChargeEnabled/);
});

test('save keeps the existing revision, payload, endpoint, guards, and success state', () => {
  assert.match(page, /if \(!id \|\| !sale \|\| !active \|\| saving \|\| saved\) return/);
  assert.match(page, /await api\.patch\(`\/sales\/\$\{id\}`/);
  assert.match(page, /expectedRevision: sale\.editVersion/);
  assert.match(page, /studentNumber: studentNumber\.trim\(\)/);
  assert.match(page, /packingCharge: Number\(packingCharge \|\| 0\)/);
  assert.match(page, /unitPrice: Number\(line\.unitPrice\)/);
  assert.match(page, /setSaved\(true\)/);
  assert.match(page, /disabled=\{saving \|\| staleConflict\}/);
});

test('Add item, Remove, and Cancel remain non-submit controls with their existing handlers', () => {
  assert.match(page, /<button type="button" onClick=\{addLine\}/);
  assert.match(page, /<button type="button" className="btn-danger btn-sm sale-edit-remove" onClick=\{\(\) => \{ removeLine\(index\)/);
  assert.match(page, /<button type="button" className="btn-secondary btn-sm" onClick=\{\(\) => navigate\(`\/sales\/\$\{sale\.id\}`\)\}/);
  assert.match(page, /<button type="submit" className="btn-primary btn-sm" disabled=\{saving \|\| staleConflict\}/);
});

test('inventory movements, negative-stock policy, revision checks, and audit behavior remain covered by safe rules tests', async () => {
  const rules = await read('../../backend/tests/sale-edit-rules.test.ts');
  assert.match(rules, /sale edit reconciliation atomically deducts into negative stock and records sale_edit movements/);
  assert.match(rules, /sale edit rejects voided sales and stale revisions/);
  assert.match(rules, /sale edit transaction rollback restores inventory, sale, student, audit, and payment state/);
});

test('Sale Edit controls use local focus and 44px sizing while preserving responsive row and summary wrapping', () => {
  assert.match(css, /\.sale-edit-page \.btn-danger\s*\{\s*min-height:\s*var\(--height-control\)/);
  assert.match(css, /\.sale-edit-line-actions\s*\{[^}]*min-height:\s*var\(--height-control\)[^}]*flex-wrap:\s*wrap/s);
  assert.match(css, /:focus-visible\s*\{\s*outline:\s*var\(--focus-ring-width\)/);
  assert.match(css, /\.sale-edit-summary > div > :last-child\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.doesNotMatch(css, /overflow-x:\s*hidden/);
});
