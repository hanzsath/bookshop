import test from 'node:test';
import assert from 'node:assert/strict';
import { displayHandOverQuantity, filterHandOverItems, handOverHeaders, handOverItemName, sortHandOverItemsBySku, toggleHandOverItemSelection } from '../src/pages/hand-over-items-model.ts';

test('hand over fixed columns remain first and selected item names follow them', () => {
  assert.deepEqual(handOverHeaders([
    { id: 'pen', label: 'Pencil' },
    { id: 'book', label: 'පිටු පොත' },
  ]), ['Student Number', 'Barcode', 'Amount with Packing', 'Pencil', 'පිටු පොත']);
});

test('language choice displays English or Sinhala with missing Sinhala falling back to English', () => {
  assert.equal(handOverItemName({ id: 'p', sku: '001', nameEn: 'Pencil', nameSi: 'පැන්සල' }, 'en'), 'Pencil');
  assert.equal(handOverItemName({ id: 'p', sku: '001', nameEn: 'Pencil', nameSi: 'පැන්සල' }, 'si'), 'පැන්සල');
  assert.equal(handOverItemName({ id: 'b', sku: '002', nameEn: 'Book', nameSi: null }, 'si'), 'Book');
});

test('preview displays zero quantities and missing quantities as a dash without changing positive values', () => {
  assert.equal(displayHandOverQuantity(0), '—');
  assert.equal(displayHandOverQuantity(undefined), '—');
  assert.equal(displayHandOverQuantity(4), 4);
});

test('item selector sorts natural numeric and alphanumeric SKUs with leading zeros preserved', () => {
  const items = [
    { id: '100', sku: '100', nameEn: 'Hundred', nameSi: null },
    { id: 'a10', sku: 'A10', nameEn: 'Alpha ten', nameSi: null },
    { id: '09', sku: '09', nameEn: 'Nine', nameSi: null },
    { id: 'a2', sku: 'A2', nameEn: 'Alpha two', nameSi: null },
    { id: '01', sku: '01', nameEn: 'One', nameSi: null },
    { id: '11', sku: '11', nameEn: 'Eleven', nameSi: null },
    { id: 'a1', sku: 'A1', nameEn: 'Alpha one', nameSi: null },
    { id: '02', sku: '02', nameEn: 'Two', nameSi: null },
    { id: '10', sku: '10', nameEn: 'Ten', nameSi: null },
    { id: '03', sku: '03', nameEn: 'Three', nameSi: null },
    { id: '20', sku: '20', nameEn: 'Twenty', nameSi: null },
  ];
  const sorted = sortHandOverItemsBySku(items);
  assert.deepEqual(sorted.slice(0, 8).map(({ sku }) => sku), ['01', '02', '03', '09', '10', '11', '20', '100']);
  assert.deepEqual(sorted.slice(8).map(({ sku }) => sku), ['A1', 'A2', 'A10']);
});

test('SKU/name searches preserve canonical order and do not depend on selected language', () => {
  const items = [
    { id: '10', sku: '10', nameEn: 'Blue Pen', nameSi: 'නිල් පෑන' },
    { id: '02', sku: '02', nameEn: 'Red Pen', nameSi: 'රතු පෑන' },
    { id: '01', sku: '01', nameEn: 'Green Pen', nameSi: 'කොළ පෑන' },
  ];
  assert.deepEqual(filterHandOverItems(items, 'pen').map(({ sku }) => sku), ['01', '02', '10']);
  assert.deepEqual(filterHandOverItems(items, 'රතු').map(({ sku }) => sku), ['02']);
  assert.deepEqual(filterHandOverItems(items, '10').map(({ sku }) => sku), ['10']);
  assert.deepEqual(sortHandOverItemsBySku(items).map(({ id }) => id), ['01', '02', '10']);
  assert.equal(handOverItemName(sortHandOverItemsBySku(items)[0], 'en'), 'Green Pen');
  assert.equal(handOverItemName(sortHandOverItemsBySku(items)[0], 'si'), 'කොළ පෑන');
});

test('duplicate and missing SKUs use deterministic item name and ID tie-breakers', () => {
  const items = [
    { id: 'missing-z', sku: '', nameEn: 'Zed' },
    { id: 'same-z', sku: '02', nameEn: 'Zed' },
    { id: 'same-b', sku: '02', nameEn: 'Book' },
    { id: 'missing-a', sku: '', nameEn: 'Apple' },
  ];
  assert.deepEqual(sortHandOverItemsBySku(items).map(({ id }) => id), ['same-b', 'same-z', 'missing-a', 'missing-z']);
});

test('selection changes do not affect canonical item order, including the last item and repeated toggles', () => {
  const items = [
    { id: 'last', sku: '47', nameEn: 'Last item', nameSi: null },
    { id: 'first', sku: '01', nameEn: 'First item', nameSi: null },
    { id: 'middle', sku: '10', nameEn: 'Middle item', nameSi: null },
  ];
  let selected = [];
  selected = toggleHandOverItemSelection(selected, 'last', true);
  selected = toggleHandOverItemSelection(selected, 'first', true);
  const repeatedSelection = toggleHandOverItemSelection(selected, 'last', true);
  assert.strictEqual(repeatedSelection, selected, 'repeated checked state is a no-op');
  assert.deepEqual(selected, ['last', 'first']);
  assert.deepEqual(filterHandOverItems(items, '').map(({ id }) => id), ['first', 'middle', 'last']);
  selected = toggleHandOverItemSelection(selected, 'last', false);
  assert.deepEqual(selected, ['first']);
});

test('selection helper supports Select All and Clear All without moving selected cards', () => {
  const visibleItems = [
    { id: '10', sku: '10', nameEn: 'Ten', nameSi: null },
    { id: '02', sku: '02', nameEn: 'Two', nameSi: null },
  ];
  const selected = visibleItems.reduce((current, item) => toggleHandOverItemSelection(current, item.id, true), []);
  assert.deepEqual(filterHandOverItems(visibleItems, '').map(({ id }) => id), ['02', '10']);
  assert.deepEqual(toggleHandOverItemSelection(selected, '02', false).filter((id) => id !== '10'), []);
});
