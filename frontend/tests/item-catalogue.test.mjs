import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  appendUniqueCatalogueItems,
  buildItemCataloguePagePath,
  fetchAllItemCataloguePages,
  ITEM_CATALOGUE_PAGE_SIZE,
  ItemCatalogueResponseError,
  parseItemCataloguePage,
  requestItemCataloguePage,
} from '../src/lib/item-catalogue.ts';

const sampleItem = (id) => ({
  id: `item-${id}`,
  sku: String(id).padStart(3, '0'),
  nameEn: `Item ${id}`,
  nameSi: `Item ${id}`,
  sellingPrice: '25.00',
  isActive: true,
  studentBillingEnabled: true,
  inventory: { quantity: 4, lowStockThreshold: 2 },
});

test('catalogue page requests use bounded offsets and server-side full-catalogue search', () => {
  assert.equal(ITEM_CATALOGUE_PAGE_SIZE, 100);
  const params = new URL(buildItemCataloguePagePath('  blue pen ', 200), 'https://bookshop.test').searchParams;
  assert.equal(params.get('q'), 'blue pen');
  assert.equal(params.get('limit'), '100');
  assert.equal(params.get('offset'), '200');
  assert.equal(params.get('studentBillingOnly'), 'true');
});

test('catalogue pages expose every record beyond the original first twelve without duplicates', async () => {
  const all = Array.from({ length: 230 }, (_, index) => ({ id: `item-${index + 1}` }));
  const requestedOffsets = [];
  const result = await fetchAllItemCataloguePages(async (path) => {
    const params = new URL(path, 'https://bookshop.test').searchParams;
    const offset = Number(params.get('offset'));
    requestedOffsets.push(offset);
    const items = all.slice(offset, offset + 100);
    return { items, total: all.length, limit: 100, offset };
  });
  assert.deepEqual(requestedOffsets, [0, 100, 200]);
  assert.equal(result.items.length, 230);
  assert.equal(new Set(result.items.map(({ id }) => id)).size, 230);
  assert.equal(result.items[229].id, 'item-230');
});

test('catalogue response parser accepts the paginated API envelope and an empty catalogue', () => {
  const firstPath = buildItemCataloguePagePath('', 0);
  const legacy = parseItemCataloguePage([sampleItem(1)], firstPath);
  assert.equal(legacy.total, 1);
  assert.equal(legacy.items[0].id, 'item-1');

  const path = buildItemCataloguePagePath('', 100);
  const paginated = parseItemCataloguePage({
    items: [sampleItem(101)], total: 201, limit: 100, offset: 100,
  }, path);
  assert.equal(paginated.items[0].id, 'item-101');
  assert.equal(paginated.total, 201);
  assert.deepEqual(parseItemCataloguePage([], firstPath).items, []);
  assert.deepEqual(parseItemCataloguePage({ items: [], total: 0, limit: 100, offset: 0 }, firstPath).items, []);
});

test('legacy array responses are paged locally and searches still reach beyond page one', () => {
  const path = buildItemCataloguePagePath('needle', 100);
  const legacyRows = Array.from({ length: 230 }, (_, index) => sampleItem(index + 1));
  const page = parseItemCataloguePage(legacyRows, path);
  assert.equal(new URL(path, 'https://bookshop.test').searchParams.get('q'), 'needle');
  assert.equal(page.items.length, 100);
  assert.equal(page.items[0].id, 'item-101');
  assert.equal(page.items[99].id, 'item-200');
});

test('missing items, malformed records, and unexpected successful API shapes fail explicitly', () => {
  const path = buildItemCataloguePagePath('', 0);
  for (const payload of [null, { error: 'wrong contract' }, { items: undefined, total: 0, limit: 100, offset: 0 }, { items: ['not an item'], total: 1, limit: 100, offset: 0 }]) {
    assert.throws(() => parseItemCataloguePage(payload, path), ItemCatalogueResponseError);
  }
});

test('network errors propagate to the page error handler instead of becoming an empty list', async () => {
  await assert.rejects(
    requestItemCataloguePage(() => Promise.reject(new Error('network unavailable')), buildItemCataloguePagePath('', 0)),
    /network unavailable/,
  );
});

test('appending a catalogue page preserves order and drops duplicate item IDs', () => {
  assert.deepEqual(
    appendUniqueCatalogueItems([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]),
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  );
});

test('catalogue hides prices and stock details while checkout billing and inventory validation remain', async () => {
  const page = await readFile(new URL('../src/pages/NewSalePage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/NewSalePage.css', import.meta.url), 'utf8');
  const catalogueStart = page.indexOf('ITEM CATALOGUE');
  const catalogueEnd = page.indexOf('RIGHT COLUMN — BILL SUMMARY', catalogueStart);
  const catalogue = page.slice(catalogueStart, catalogueEnd);
  assert.doesNotMatch(catalogue, /sellingPrice|parseMoneyToCents|Rs\s*\{/);
  assert.doesNotMatch(catalogue, /in stock|Out of stock|stock quantity|availableStock/i);
  assert.match(catalogue, /Selected/);
  assert.match(page, /Subtotal/);
  assert.match(page, /Grand total/);
  assert.match(page, /selectedItemIssue\(/);
  assert.doesNotMatch(page, /quantity > available|Insufficient stock|stock override|overrideReason|overrideStock/i);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('New Sale parses API data before storing it and handles failed requests in error state', async () => {
  const page = await readFile(new URL('../src/pages/NewSalePage.tsx', import.meta.url), 'utf8');
  assert.match(page, /useState<Item\[]>\(\[\]\)/);
  assert.match(page, /requestItemCataloguePage<Item>/);
  assert.match(page, /setItems\(result\.items\)/);
  assert.match(page, /setItemsError\(true\)/);
  assert.match(page, /Retry catalogue/);
});
