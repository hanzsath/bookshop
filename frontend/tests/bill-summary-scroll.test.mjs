import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getBillSummaryScrollTarget } from '../src/lib/bill-summary-scroll.ts';

const rowHeight = 72;
const visibleRows = 5;

function metricsForRow(count, targetIndex) {
  const clientHeight = rowHeight * Math.min(count, visibleRows);
  const scrollHeight = rowHeight * count;
  const scrollTop = 0;
  return {
    scrollTop,
    scrollHeight,
    clientHeight,
    containerTop: 100,
    containerBottom: 100 + clientHeight,
    rowTop: 100 + targetIndex * rowHeight,
    rowBottom: 100 + (targetIndex + 1) * rowHeight,
  };
}

test('Bill Summary keeps the newest row visible for 1, 5, 6, 10, and 20 items', () => {
  for (const count of [1, 5, 6, 10, 20]) {
    const target = getBillSummaryScrollTarget(metricsForRow(count, count - 1));
    if (count <= visibleRows) {
      assert.equal(target, null, `${count} items should already fit`);
    } else {
      assert.equal(target, (count - visibleRows) * rowHeight, `${count} items should reveal the newest row`);
    }
  }
});

test('scroll target reveals a duplicate item row in place and can scroll upward', () => {
  const duplicateRow = metricsForRow(10, 7);
  assert.equal(getBillSummaryScrollTarget(duplicateRow), 226);

  const rowAbove = {
    ...duplicateRow,
    scrollTop: 5 * rowHeight,
    rowTop: 100,
    rowBottom: 100 + rowHeight,
  };
  assert.equal(getBillSummaryScrollTarget(rowAbove), 5 * rowHeight - 10);
});

test('visible rows do not cause scrolling and scroll positions remain bounded', () => {
  const visible = metricsForRow(10, 2);
  assert.equal(getBillSummaryScrollTarget(visible), null);

  const atEnd = { ...metricsForRow(6, 5), scrollTop: 500 };
  assert.equal(getBillSummaryScrollTarget(atEnd), 72);
});

test('only adding an item marks a row for reveal; quantity edits and removal do not', async () => {
  const source = await readFile(new URL('../src/pages/NewSalePage.tsx', import.meta.url), 'utf8');
  const addItem = source.slice(source.indexOf('function addItem('), source.indexOf('\n  function setQty('));
  const setQty = source.slice(source.indexOf('function setQty('), source.indexOf('\n  function ' , source.indexOf('function setQty(') + 1));

  assert.match(addItem, /itemAddedToReveal\.current\s*=\s*id/);
  assert.match(addItem, /\[id\]: \(current\[id\] \?\? 0\) \+ 1/);
  assert.doesNotMatch(setQty, /itemAddedToReveal/);
  assert.match(source, /billLineRefs\.current\.get\(itemId\)/);
  assert.doesNotMatch(source, /scrollIntoView/);
});

test('Bill Summary list is independently scrollable, keyboard reachable, and motion aware', async () => {
  const source = await readFile(new URL('../src/pages/NewSalePage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/NewSalePage.css', import.meta.url), 'utf8');
  const listMarkup = source.slice(source.indexOf('ref={billLinesRef}'), source.indexOf('{!hasItems', source.indexOf('ref={billLinesRef}')));

  assert.match(listMarkup, /role="region"/);
  assert.match(listMarkup, /aria-label="Bill items"/);
  assert.match(listMarkup, /tabIndex=\{0\}/);
  assert.match(css, /\.sale-bill-lines\s*\{[^}]*max-height:\s*min\(25rem,\s*55vh\)[^}]*overflow-y:\s*auto/s);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(source, /list\.scrollTo\(\{\s*top:\s*target,\s*behavior:/);
});
