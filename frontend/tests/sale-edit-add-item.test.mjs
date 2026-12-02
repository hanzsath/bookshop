import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const page = await read('../src/pages/SaleEditPage.tsx');
const css = await read('../src/pages/SaleEditPage.css');

function addLineBody() {
  return page.match(/function addLine\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? '';
}

test('Add item appends an unselected editable row without issuing a request', () => {
  const handler = addLineBody();
  assert.match(page, /<button type="button" onClick=\{addLine\}[^>]*>Add item<\/button>/);
  assert.match(handler, /setLines\(\(current\) => \[\.\.\.current, \{ itemId: '', quantity: 1, unitPrice: '0' \}\]\);/);
  assert.doesNotMatch(handler, /api\.(?:get|post|put|patch|delete)\(/);
  assert.match(page, /<option value="">Select item<\/option>/);
});

test('new item row is scrolled into view and focused above the sticky save controls', () => {
  assert.match(page, /focusAddedLineRef\.current = true/);
  assert.match(page, /if \(!focusAddedLineRef\.current \|\| lines\.length === 0\) return/);
  assert.match(page, /itemSelect\.scrollIntoView\?\.\(\{ block: 'nearest', behavior: 'auto' \}\)/);
  assert.match(page, /itemSelect\.focus\(\{ preventScroll: true \}\)/);
  assert.match(css, /scroll-margin-block:\s*0\.75rem 6rem/);
  assert.match(css, /\.sale-edit-actions\s*\{[^}]*position:\s*sticky/s);
});

test('catalogue options and stock values retain existing zero and negative-stock eligibility', () => {
  assert.match(page, /\{items\.map\(\(item\) => \(/);
  assert.match(page, /unitPrice: itemMap\.get\(e\.target\.value\)\?\.sellingPrice \?\? '0'/);
  assert.match(page, /const available = option\?\.inventory\?\.quantity \?\? 0/);
  assert.doesNotMatch(page, /items\.filter\([\s\S]{0,180}(?:inventory|quantity|stock)/i);
});

test('empty or unavailable catalogue gives a clear accessible explanation', () => {
  const handler = addLineBody();
  assert.match(handler, /if \(!itemCatalogueLoaded\)[\s\S]*?setAddItemMessage\('The item list is unavailable/);
  assert.match(handler, /if \(items\.length === 0\)[\s\S]*?setAddItemMessage\('No eligible items are available/);
  assert.match(page, /className="sale-edit-item-message" role="status" aria-live="polite"/);
  assert.match(css, /\.sale-edit-item-message\s*\{[^}]*var\(--color-info-background\)/s);
});

test('selection, removal, and displayed totals continue to use existing line state', () => {
  assert.match(page, /adjustLine\(index, \{ itemId: e\.target\.value, unitPrice: itemMap\.get\(e\.target\.value\)\?\.sellingPrice \?\? '0' \}\)/);
  assert.match(page, /onClick=\{\(\) => \{ removeLine\(index\)/);
  assert.match(page, /const subtotal = useMemo\(/);
  assert.match(page, /return sum \+ quantity \* unitPrice/);
  assert.match(page, /const grandTotal = useMemo\(\(\) => subtotal \+ Number\(packingCharge \|\| 0\)/);
  assert.match(page, /items: lines\.map\(\(line\) => \(/);
});
