import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const component = await readFile(new URL('../src/components/SmartSearchDetail.tsx', import.meta.url), 'utf8');
const palette = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/components/SmartSearchDetail.css', import.meta.url), 'utf8');

test('Smart result records open the ID-addressed detail API within the existing palette', () => {
  assert.match(palette, /setSelectedSmartRecord\(\{ type: record\.type, id: record\.id \}\)/);
  assert.match(palette, /<SmartSearchDetail selection=\{selectedSmartRecord\}/);
  assert.match(palette, /key=\{`\$\{record\.type\}-\$\{record\.id\}`\}/);
  assert.doesNotMatch(palette, /setActive\(/);
  assert.match(palette, /Scope: \{smartScope\}/);
  assert.match(palette, /selectedSmartResultId\.current = `\$\{listboxId\}-option-\$\{index\}`/);
  assert.match(palette, /requestAnimationFrame\(\(\) => \{ document\.getElementById\(resultId\)/);
  assert.match(component, /`\/search\/smart\/sales\/\$\{encodeURIComponent\(selection\.id\)\}`/);
  assert.match(component, /`\/search\/smart\/students\/\$\{encodeURIComponent\(selection\.id\)\}`/);
  assert.match(component, /Back to results/);
  assert.match(palette, /navigate\(`\/sales\/\$\{hit\.id\}`\)/);
});

test('detail loading cancels stale requests and never writes record data to browser storage', () => {
  assert.match(component, /new AbortController\(\)/);
  assert.match(component, /controller\.signal\.aborted/);
  assert.match(component, /requestId\.current !== id/);
  assert.match(component, /controller\.abort\(\)/);
  assert.doesNotMatch(component, /localStorage|sessionStorage/);
});

test('sale and student details use exact LKR values and Colombo timestamps', () => {
  assert.match(component, /formatExactLkr\(detail\.amounts\.grandTotal\)/);
  assert.match(component, /formatExactLkr\(item\.lineTotal\)/);
  assert.match(component, /timeZone: 'Asia\/Colombo'/);
  assert.match(component, /voidReason/);
  assert.match(component, /current catalog name/);
});

test('associated item, activity, and sale pages are bounded and user-loadable', () => {
  assert.match(component, /detail\.items\.hasMore/);
  assert.match(component, /detail\.activity\.hasMore/);
  assert.match(component, /detail\.sales\.hasMore/);
  assert.match(component, /Load more items/);
  assert.match(component, /Load more activity/);
  assert.match(component, /Load more sales/);
  assert.match(component, /records: \[\.\.\.current\.sales\.records, \.\.\.next\.sales\.records\]/);
});

test('the detail view is read-only and uses accessible controls with mobile styles', () => {
  assert.match(component, /aria-label="Read-only record details"/);
  assert.match(component, /aria-label="Back to search results"/);
  assert.match(component, /Copy sale number/);
  assert.match(component, /Copy barcode/);
  assert.match(component, /Copy student number/);
  assert.doesNotMatch(component, /api\.(?:post|put|patch|del)\(/);
  assert.match(styles, /max-width: 640px/);
  assert.match(styles, /prefers-reduced-motion/);
});

test('privileged detail selection is cleared on role and identity changes', () => {
  assert.match(palette, /setSelectedSmartRecord\(null\)/);
  assert.match(palette, /\[user\?\.id, user\?\.role\]/);
});
