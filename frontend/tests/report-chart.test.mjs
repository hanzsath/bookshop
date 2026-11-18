import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatReportAxisMoney,
  formatReportTrendPeriod,
  reportChartTicks,
} from '../src/lib/report-chart.ts';

test('chart ticks show the selected range from low at the bottom to high at the top', () => {
  const ticks = reportChartTicks(0, 100, 20, 220, 20);

  assert.equal(ticks.length, 5);
  assert.equal(ticks[0].value, 0);
  assert.equal(ticks[0].y, 200);
  assert.equal(ticks.at(-1).value, 100);
  assert.equal(ticks.at(-1).y, 20);
});

test('flat chart ranges use one centered tick', () => {
  assert.deepEqual(reportChartTicks(0, 0, 20, 220, 20), [
    { fraction: 0.5, value: 0, y: 110 },
  ]);
});

test('chart axis values use compact rupee formatting', () => {
  assert.match(formatReportAxisMoney(125000), /^Rs\s*125K$/i);
});

test('chart period labels format valid dates and preserve invalid input', () => {
  assert.match(formatReportTrendPeriod('2026-03-12', 'day'), /12/);
  assert.match(formatReportTrendPeriod('2026-03-01', 'month'), /Mar/);
  assert.equal(formatReportTrendPeriod('unknown', 'day'), 'unknown');
});
