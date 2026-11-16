import test from 'node:test';
import assert from 'node:assert/strict';
import { reportBucketRange } from '../src/lib/report-overview.ts';

test('daily overview points stay within the selected report period', () => {
  assert.deepEqual(
    reportBucketRange('2026-03-12', 'day', '2026-03-01', '2026-03-31'),
    ['2026-03-12', '2026-03-12'],
  );
});

test('weekly overview points cover Monday through Sunday and clamp to report dates', () => {
  assert.deepEqual(
    reportBucketRange('2026-03-09', 'week', '2026-03-11', '2026-03-14'),
    ['2026-03-11', '2026-03-14'],
  );
});

test('monthly overview points handle month length and clamp the selected range', () => {
  assert.deepEqual(
    reportBucketRange('2026-02-01', 'month', '2026-02-03', '2026-02-28'),
    ['2026-02-03', '2026-02-28'],
  );
});
