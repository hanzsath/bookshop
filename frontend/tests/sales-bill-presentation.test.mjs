import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const sales = await read('../src/pages/SalesPage.tsx');
const salesCss = await read('../src/pages/SalesPage.css');
const bill = await read('../src/pages/BillPage.tsx');
const billCss = await read('../src/pages/BillPage.css');

test('Sales Records keeps the existing route destinations, status filters, columns, and actions', () => {
  assert.match(sales, /to="\/sales\/new"/);
  assert.match(sales, /to=\{`\/sales\/\$\{sale\.id\}`\}/);
  assert.match(sales, /to=\{`\/sales\/\$\{sale\.id\}\/edit`\}/);
  for (const label of ['All bills', 'Completed', 'Voided', 'Invoice / Sale number', 'Student number', 'Barcode number', 'Total', 'Status', 'Date', 'Actions']) {
    assert.ok(sales.includes(label), `Expected existing Sales label: ${label}`);
  }
  assert.match(sales, /sales-filter inline-flex/);
  assert.match(sales, /aria-pressed=\{selected\}/);
});

test('Sales financial summary remains protected by the existing visibility policy', () => {
  assert.match(sales, /canShowCompletedSalesValue\(user\)/);
  assert.match(sales, /\{showCompletedSalesValue\s*&&\s*<div/);
  assert.match(sales, /completedValue === null \? '—'/);
  assert.match(sales, /sale\.grandTotal/);
});

test('Sales void confirmation keeps its required reason, confirmation text, and guarded request', () => {
  assert.match(sales, /Reason for voiding/);
  assert.match(sales, /Void this bill\?/);
  assert.match(sales, /if \(!voidTarget \|\| voiding\) return/);
  assert.match(sales, /api\.post\(`\/sales\/\$\{voidTarget\.id\}\/void`, \{ reason \}\)/);
  assert.match(sales, /disabled=\{voiding \|\| !voidReason\.trim\(\)\}/);
});

test('Sales table retains local horizontal scrolling and its 1000px readable minimum', () => {
  assert.match(sales, /sales-table-scroll overflow-x-auto/);
  assert.match(salesCss, /\.sales-table-scroll \.table-base\s*\{[^}]*min-width:\s*1000px/s);
  assert.doesNotMatch(salesCss, /overflow-x:\s*hidden/);
});

test('Sales interactive targets use the standard control height and visible local focus', () => {
  assert.match(salesCss, /\.sales-filters button\s*\{\s*min-height:\s*var\(--height-control\)/);
  assert.match(salesCss, /\.sales-actions-cell \.sales-action--void\s*\{[^}]*min-height:\s*var\(--height-control\)[^}]*min-width:\s*var\(--height-control\)/s);
  assert.match(salesCss, /\.sales-filters button:focus-visible/);
  assert.match(salesCss, /prefers-reduced-motion:\s*reduce/);
});

test('Bill Details keeps saved totals, item order, existing retrieval, and PDF action', () => {
  assert.match(bill, /api\s*\.get<SaleDetail>\(`\/sales\/\$\{id\}`\)/);
  assert.match(bill, /sale\.items\.map\(\(line, index\)/);
  assert.match(bill, /money\(sale\.subtotal\)/);
  assert.match(bill, /money\(sale\.packingCharge\)/);
  assert.match(bill, /money\(sale\.grandTotal\)/);
  assert.match(bill, /`\/sales\/\$\{sale\.id\}\/pdf`/);
  assert.match(bill, /to="\/sales"/);
  assert.match(bill, /to=\{`\/sales\/\$\{sale\.id\}\/edit`\}/);
});

test('Bill Details preserves the independently scrollable item table and print-specific rules', () => {
  assert.match(bill, /<div className="overflow-x-auto">\s*<table className="table-base min-w-\[620px\]">/);
  assert.match(billCss, /@media print\s*\{\s*\.bill-page \.bill-items \.table-base tbody td\s*\{\s*padding:\s*8pt 6pt/s);
  assert.match(bill, /className="bill-actions no-print/);
  assert.match(billCss, /@media screen\s*\{/);
});

test('Bill screen styling keeps long content readable without changing its screen/print split', () => {
  assert.match(billCss, /\.bill-header h1\s*\{\s*overflow-wrap:\s*anywhere/);
  assert.match(billCss, /tbody td:nth-child\(2\)\s*\{\s*overflow-wrap:\s*anywhere/);
  assert.match(billCss, /\.bill-actions \.btn:focus-visible/);
  assert.match(billCss, /prefers-reduced-motion|@media screen/);
});
