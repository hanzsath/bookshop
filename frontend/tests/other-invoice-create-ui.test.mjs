import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sortHandOverItemsBySku } from '../src/pages/hand-over-items-model.ts';

const source = await readFile(fileURLToPath(new URL('../src/pages/OtherInvoiceCreatePage.tsx', import.meta.url)), 'utf8');

test('Other Invoice catalogue uses natural SKU ordering independent of cart selection and view', () => {
  const items = [
    { id: '100', sku: '100', nameEn: 'Hundred', nameSi: null },
    { id: 'a10', sku: 'A10', nameEn: 'Alpha ten', nameSi: null },
    { id: '02', sku: '02', nameEn: 'Two', nameSi: null },
    { id: 'a2', sku: 'A2', nameEn: 'Alpha two', nameSi: null },
    { id: '01', sku: '01', nameEn: 'One', nameSi: null },
  ];
  assert.deepEqual(sortHandOverItemsBySku(items).map((item) => item.sku), ['01', '02', '100', 'A2', 'A10']);
  assert.match(source, /const orderedItems = useMemo\(\(\) => \[\.\.\.items\]\.sort\(compareHandOverItemSku\), \[items\]\)/);
  assert.match(source, /orderedItems\.map\(\(item\)/);
  assert.match(source, /key=\{item\.id\}/);
});

test('catalogue view switching is accessible and does not replace invoice selection state', () => {
  assert.match(source, /useState<'grid' \| 'list'>\(initialCatalogueView\)/);
  assert.match(source, /aria-pressed=\{catalogueView === 'grid'\}/);
  assert.match(source, /aria-pressed=\{catalogueView === 'list'\}/);
  assert.match(source, /setCatalogueView\('grid'\)/);
  assert.match(source, /setCatalogueView\('list'\)/);
  assert.match(source, /window\.localStorage\.setItem\('other-invoice-catalogue-view', catalogueView\)/);
  assert.match(source, /function addItem\(item: OtherInvoiceItemOption\)/);
  assert.match(source, /isOtherInvoiceStockUnavailable\(item\.stockQuantity\)/);
  assert.match(source, /disabled=\{unavailable \|\| atLimit\}/);
});

test('new Other Invoices require configured business identity and explain the missing setting', () => {
  assert.match(source, /businessNameMissing = !isEditing && Boolean\(config && !config\.businessName\.trim\(\)\)/);
  assert.match(source, /!businessNameMissing/);
  assert.match(source, /Configure the business name in Settings before creating an Other Invoice/);
});
