import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

const [salesCss, editCss, studentsCss, itemsCss, stockCss, stockPage] = await Promise.all([
  read('../src/pages/SalesPage.css'),
  read('../src/pages/SaleEditPage.css'),
  read('../src/pages/StudentsPages.css'),
  read('../src/pages/ItemsPage.css'),
  read('../src/pages/StockPage.css'),
  read('../src/pages/StockPage.tsx'),
]);

test('M6 operational tables retain semantic numeric styling, touch overflow, and visible focus', () => {
  for (const [name, css] of [
    ['sales', salesCss], ['students', studentsCss], ['items', itemsCss], ['stock', stockCss],
  ]) {
    assert.match(css, /var\(--color-focus-ring\)/, `${name} focus treatment`);
    assert.match(css, /font-variant-numeric:\s*tabular-nums/, `${name} numeric alignment`);
  }
  assert.match(salesCss, /min-width:\s*1000px/);
  assert.match(studentsCss, /students-list-table \{ min-width:/);
  assert.match(itemsCss, /-webkit-overflow-scrolling:\s*touch/);
  assert.match(stockCss, /-webkit-overflow-scrolling:\s*touch/);
});

test('M6 negative stock presentation is additive and leaves quantity rendering intact', () => {
  assert.match(stockPage, /stock-quantity--\$\{status\}\$\{qty < 0 \? ' stock-quantity--negative' : ''\}/);
  assert.match(stockPage, /\{qty\.toLocaleString\(\)\}/);
  assert.match(stockCss, /\.stock-quantity--negative\s*\{[^}]*var\(--color-danger-text\)/s);
  assert.match(stockCss, /@media \(prefers-reduced-motion:\s*reduce\)/);
});

test('M6 sale amendment presentation keeps sticky summary actions safe-area aware', () => {
  assert.match(editCss, /\.sale-edit-actions\s*\{[^}]*position:\s*sticky/s);
  assert.match(editCss, /env\(safe-area-inset-bottom\)/);
  assert.match(editCss, /@media \(prefers-reduced-motion:\s*reduce\)/);
});
