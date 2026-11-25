import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/pages/ExportsPage.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/styles/ExportsPage.css', import.meta.url), 'utf8');

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

test('hand over item cards remain in canonical order with stable ID keys', () => {
  assert.match(source, /filteredItems\.map\(\(item\)\s*=>/);
  assert.match(source, /key=\{item\.id\}/);
  assert.doesNotMatch(source, /selectedItemIds\.includes\([^)]*\)[\s\S]{0,100}\.sort\(/);
});

test('selecting items does not call scroll or force focus, and native checkbox focus stays accessible', () => {
  assert.doesNotMatch(source, /scrollIntoView|scrollTo\(|scrollTop\s*=|\.focus\(/);
  assert.match(css, /input:focus-visible \+ \.exports-checkbox-mark/);
  assert.match(source, /aria-live="polite"\s*>\{selectedItemIds\.length\} selected/);
});

test('item area is an unbounded responsive grid without a nested vertical scroller', () => {
  const list = rule('.exports-item-list');
  assert.match(list, /grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(100%,\s*235px\),\s*1fr\)\)/);
  assert.doesNotMatch(list, /max-height|overflow(?:-y)?:/);
  const card = rule('.exports-item-option');
  assert.match(card, /min-height:\s*50px/);
  assert.match(card, /border:\s*1px solid/);
  assert.match(card, /position:\s*relative/);
  assert.match(rule('.exports-item-copy strong'), /overflow-wrap:\s*anywhere/);
});

test('selection, filtering, language, preview, and export controls remain wired', () => {
  assert.match(source, /toggleHandOverItemSelection\(current, id, checked\)/);
  assert.match(source, /selectedItemIds, \.\.\.filteredItems\.map\(\(item\) => item\.id\)/);
  assert.match(source, /setSelectedItemIds\(\[\]\)/);
  assert.match(source, /filterHandOverItems\(items, itemQuery\)/);
  assert.match(source, /handOverItemName\(item, language\)/);
  assert.match(source, /\/exports\/hand-over-items\/preview/);
  assert.match(source, /\/api\/exports\/hand-over-items\/download/);
});
