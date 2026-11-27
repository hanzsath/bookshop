import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const page = await read('../src/pages/NewSalePage.tsx');
const css = await read('../src/pages/NewSalePage.css');

test('student selection retains existing lookup, selection, and clear controls while names can wrap', () => {
  assert.match(page, /id="student-search"/);
  assert.match(page, /selectStudentLookupMatch\(existingResults, student\.id\)/);
  assert.match(page, /setExistingSelected\(selected\)/);
  assert.match(page, /onClick=\{\(\) => setExistingSelected\(null\)\}/);
  assert.match(css, /\.sale-student-selected p\.truncate,[\s\S]*?\.sale-student-result p\.truncate,[\s\S]*?white-space:\s*normal/);
});

test('catalogue view and density controls retain their existing preference interactions', () => {
  assert.match(page, /aria-label="Catalogue view"/);
  assert.match(page, /aria-label="Items per row"/);
  assert.match(page, /setItemView\('grid'\)[\s\S]*?setPreferencesDirty\(true\)/);
  assert.match(page, /setItemsPerRow\(count\)[\s\S]*?setPreferencesDirty\(true\)/);
  assert.match(css, /\[aria-label="Catalogue view"\] button[\s\S]*?min-height:\s*var\(--height-control\)/);
  assert.match(css, /\[aria-label="Items per row"\] button[\s\S]*?min-width:\s*var\(--height-control\)/);
});

test('quantity and removal controls keep their current handlers and accessible item names', () => {
  assert.match(page, /aria-label=\{`Decrease \$\{item\.nameSi \|\| item\.sku\} quantity`\}/);
  assert.match(page, /aria-label=\{`Quantity for \$\{item\.nameSi \|\| item\.sku\}`\}/);
  assert.match(page, /aria-label=\{`Increase \$\{item\.nameSi \|\| item\.sku\} quantity`\}/);
  assert.match(page, /aria-label=\{`Remove \$\{item\.nameSi \|\| item\.sku\}`\}/);
  assert.match(css, /\.sale-bill-line button,[\s\S]*?\.sale-bill-line input,[\s\S]*?min-height:\s*var\(--height-control\)/);
  assert.match(css, /\.sale-bill-line button,[\s\S]*?min-width:\s*var\(--height-control\)/);
});

test('Bill Summary preserves the bounded independent list and automatic reveal lifecycle', () => {
  assert.match(page, /className="sale-bill-lines px-4 py-1"/);
  assert.match(page, /role="region"[\s\S]*?aria-label="Bill items"[\s\S]*?tabIndex=\{0\}/);
  assert.match(page, /itemAddedToReveal\.current = id/);
  assert.match(page, /getBillSummaryScrollTarget\(/);
  assert.match(page, /list\.scrollTo\(\{\s*top: target,\s*behavior:/);
  assert.match(css, /\.sale-bill-lines\s*\{[^}]*max-height:\s*min\(25rem,\s*55vh\)[^}]*overflow-y:\s*auto/s);
});

test('existing sale calculations, packing validation, and payload remain authoritative', () => {
  assert.match(page, /calculateSubtotalCents\(selectedLines\)/);
  assert.match(page, /const grandCents = subtotalCents \+ packingCents/);
  assert.match(page, /isValidSaleQuantity\(quantity\)/);
  assert.match(page, /isValidPackingCharge\(packingCharge, active\.packingChargeEnabled\)/);
  assert.match(page, /packingCharge:\s*active\.packingChargeEnabled\s*\?\s*packingCents \/ 100/);
  assert.match(page, /api\.post<\{ id: string; saleNumber: string \}>\([\s\S]*?'\/sales\/with-student',[\s\S]*?payload/);
});

test('submission remains a guarded explicit button action with existing eligibility and busy state', () => {
  assert.match(page, /async function submit\(\)\s*\{\s*if \(busy\) return/);
  assert.match(page, /disabled=\{\s*!hasItems \|\|\s*busy \|\|\s*itemsLoading \|\|\s*itemsError \|\|\s*hasInvalidSelectedItems/s);
  assert.match(page, /type="button"[\s\S]*?onClick=\{\(\) => void submit\(\)\}/);
  assert.match(page, /setCreatedSale\(created\)/);
});

test('regular catalogue selection does not add a stock-quantity restriction', () => {
  const start = page.indexOf('function selectedItemIssue(');
  const end = page.indexOf('\n  const selectedLines', start);
  const validation = page.slice(start, end);
  assert.match(validation, /!item\.isActive/);
  assert.match(validation, /!item\.studentBillingEnabled/);
  assert.doesNotMatch(validation, /inventory|stock|quantity\s*>/i);
});

test('responsive and reduced-motion styles remain page-scoped', () => {
  assert.match(css, /\.new-sale-workspace/);
  assert.match(css, /@media \(max-width:\s*640px\)/);
  assert.match(css, /@media \(min-width:\s*1024px\)/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(css, /(^|\n)\s*html\s*\{/);
});
