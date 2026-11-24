import test from 'node:test';
import assert from 'node:assert/strict';
import { displayHandOverQuantity, handOverHeaders, handOverItemName } from '../src/pages/hand-over-items-model.ts';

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
