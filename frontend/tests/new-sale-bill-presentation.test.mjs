import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [sale, saleCss, bill, billCss, app] = await Promise.all([
  read('../src/pages/NewSalePage.tsx'),
  read('../src/pages/NewSalePage.css'),
  read('../src/pages/BillPage.tsx'),
  read('../src/pages/BillPage.css'),
  read('../src/App.tsx'),
]);

test('New Sale keeps the current student, company, item and single-submit boundaries', () => {
  assert.match(app, /CompanyPermissionOnly permission="sales:create"><NewSalePage \/><\/CompanyPermissionOnly>/);
  assert.match(sale, /active\?\.permissions\?\.includes\('students:edit'\)/);
  assert.match(sale, /companyId=\$\{encodeURIComponent\(active\.id\)\}/);
  assert.match(sale, /api\.post<[\s\S]*?\(\s*'\/sales\/with-student',[\s\S]*?payload/);
  assert.match(sale, /aria-busy=\{busy\}/);
  assert.match(sale, /if \(busy\) return/);
});

test('New Sale preserves all catalogue densities, product colors, and selected item affordances', () => {
  assert.match(sale, /\[2, 4, 6, 8\] as const/);
  assert.match(sale, /item\.colorCode \|\| DEFAULT_ITEM_COLOR/);
  assert.match(sale, /style=\{\{ backgroundColor: itemColor \}\}/);
  assert.match(sale, /style=\{\{ color: itemTextColor \}\}/);
  assert.match(sale, /aria-pressed=\{alreadyAdded\}/);
  assert.match(sale, /itemsPerRow === 2[\s\S]*itemsPerRow === 4[\s\S]*itemsPerRow === 6/);
  assert.match(saleCss, /\.sale-item-selected\s*\{[^}]*background-image:\s*none/s);
  assert.match(saleCss, /\.sale-item-card:focus-visible:not\(:disabled\)/);
});

test('Bill summary retains named quantity/removal controls and existing integer-cent totals', () => {
  assert.match(sale, /aria-label=\{`Decrease \$\{item\.nameSi \|\| item\.sku\} quantity`\}/);
  assert.match(sale, /aria-label=\{`Increase \$\{item\.nameSi \|\| item\.sku\} quantity`\}/);
  assert.match(sale, /aria-label=\{`Remove \$\{item\.nameSi \|\| item\.sku\}`\}/);
  assert.match(sale, /calculateSubtotalCents\(selectedLines\)/);
  assert.match(sale, /const grandCents = subtotalCents \+ packingCents/);
  assert.match(sale, /formatCents\(grandCents\)/);
  assert.match(saleCss, /\.new-sale-page \.sale-grand-total\s*\{[^}]*var\(--color-brand-primary-soft\)/s);
});

test('Bill detail retains saved values, actions, role restriction, and screen-only presentation', () => {
  assert.match(bill, /money\(sale\.subtotal\)/);
  assert.match(bill, /money\(sale\.packingCharge\)/);
  assert.match(bill, /money\(sale\.grandTotal\)/);
  assert.match(bill, /\{user\?\.role !== 'viewer' && <button[\s\S]*Export PDF/);
  assert.match(bill, /sale\.canEdit && !isVoid/);
  assert.match(billCss, /@media screen\s*\{/);
  assert.match(billCss, /@media print\s*\{\s*\.bill-page \.bill-items \.table-base tbody td\s*\{\s*padding:\s*8pt 6pt/s);
});

test('M5 motion stays short and reduced-motion aware without product entrance animation', () => {
  assert.match(saleCss, /transition: transform var\(--motion-fast\)/);
  assert.match(saleCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(saleCss, /sale-card-border-travel|sale-panel-in|sale-quantity-in/);
  assert.match(saleCss, /\.sale-bill-actions \{[^}]*env\(safe-area-inset-bottom\)/s);
});
