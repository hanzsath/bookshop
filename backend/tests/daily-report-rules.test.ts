import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseReportDate,
  summarizeItemMovements,
  getStockStatus,
} from '../src/modules/automation/daily-report-rules.js';

test('converts Colombo calendar day into UTC boundaries', () => {
  const range = parseReportDate('2026-11-15');

  assert.equal(range.start.toISOString(), '2026-11-14T18:30:00.000Z');
  assert.equal(range.end.toISOString(), '2026-11-15T18:30:00.000Z');
});

test('rejects invalid report dates', () => {
  assert.throws(() => parseReportDate('2026-02-30'));
  assert.throws(() => parseReportDate('15-11-2026'));
});

test('summarizes sale, edit, and void stock movements', () => {
  const result = summarizeItemMovements({
    sale: -10,
    saleEdit: -2,
    voidReversal: 3,
  });

  assert.deepEqual(result, {
    grossSold: 10,
    saleCorrectionStockDelta: -2,
    voidRestored: 3,
    netSold: 9,
  });
});

test('handles restored stock from sale edits', () => {
  const result = summarizeItemMovements({
    sale: -10,
    saleEdit: 2,
    voidReversal: 0,
  });

  assert.equal(result.grossSold, 10);
  assert.equal(result.saleCorrectionStockDelta, 2);
  assert.equal(result.netSold, 8);
});

test('classifies stock levels correctly', () => {
  assert.equal(getStockStatus(-1, 10), 'critical');
  assert.equal(getStockStatus(0, 10), 'out');
  assert.equal(getStockStatus(5, 10), 'low');
  assert.equal(getStockStatus(10, 10), 'low');
  assert.equal(getStockStatus(11, 10), 'normal');
});
