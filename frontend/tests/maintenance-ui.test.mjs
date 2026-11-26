import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  getCountdownParts,
  getMaintenanceProgress,
  MAINTENANCE_DURATION_PRESETS,
  serverClockOffset,
  subscribeCountdownClock,
  validateMaintenanceDurationInput,
} from '../src/lib/maintenance-ui.ts';

test('countdown is derived from an absolute server ETA and survives refreshes', () => {
  const end = '2026-11-27T12:00:00.000Z';
  assert.deepEqual(getCountdownParts(end, Date.parse('2026-11-27T11:00:00.000Z')), {
    hours: 1, minutes: 0, seconds: 0, totalSeconds: 3600, expired: false,
  });
  assert.deepEqual(getCountdownParts(end, Date.parse('2026-11-27T11:00:01.000Z')), {
    hours: 0, minutes: 59, seconds: 59, totalSeconds: 3599, expired: false,
  });
  assert.equal(getCountdownParts('2026-11-27T12:30:00.000Z', Date.parse('2026-11-27T12:00:00.000Z'))?.totalSeconds, 1800);
});

test('server time offset adjusts client clock when valid and safely falls back when missing', () => {
  const clientTime = Date.parse('2026-11-27T11:00:00.000Z');
  const offset = serverClockOffset('2026-11-27T11:05:00.000Z', clientTime);
  assert.equal(offset, 5 * 60_000);
  assert.equal(getCountdownParts('2026-11-27T12:00:00.000Z', clientTime + offset)?.totalSeconds, 3300);
  assert.equal(serverClockOffset('invalid', clientTime), 0);
  assert.equal(serverClockOffset(null, clientTime), 0);
});

test('invalid and missing ETA values produce no countdown', () => {
  assert.equal(getCountdownParts(null, Date.now()), null);
  assert.equal(getCountdownParts('', Date.now()), null);
  assert.equal(getCountdownParts('not-a-date', Date.now()), null);
  assert.equal(getCountdownParts('2026-11-27T12:00:00.000Z', Number.NaN), null);
});

test('expired countdown clamps at zero and never becomes negative', () => {
  const result = getCountdownParts('2026-11-27T10:00:00.000Z', Date.parse('2026-11-27T10:00:30.000Z'));
  assert.deepEqual(result, { hours: 0, minutes: 0, seconds: 0, totalSeconds: 0, expired: true });
});

test('progress is bounded, requires a meaningful start and end, and recalculates when ETA extends', () => {
  const start = '2026-11-27T10:00:00.000Z';
  const firstEnd = '2026-11-27T11:00:00.000Z';
  const extendedEnd = '2026-11-27T12:00:00.000Z';
  const now = Date.parse('2026-11-27T10:30:00.000Z');
  assert.equal(getMaintenanceProgress(start, firstEnd, now), 50);
  assert.equal(getMaintenanceProgress(start, extendedEnd, now), 25);
  assert.equal(getMaintenanceProgress(start, firstEnd, Date.parse('2026-11-27T09:00:00.000Z')), 0);
  assert.equal(getMaintenanceProgress(start, firstEnd, Date.parse('2026-11-27T13:00:00.000Z')), 100);
  assert.equal(getMaintenanceProgress(null, firstEnd, now), null);
  assert.equal(getMaintenanceProgress(start, start, now), null);
  assert.equal(getMaintenanceProgress(start, 'invalid', now), null);
});

test('countdown clock ticks each second, refreshes on visible tabs, and cleans up timer and listener', () => {
  let nextTimerId = 1;
  let callback;
  let clearedId = null;
  let listener = null;
  let removedListener = null;
  const scheduler = {
    setInterval(fn, delay) { assert.equal(delay, 1000); callback = fn; return nextTimerId++; },
    clearInterval(id) { clearedId = id; },
  };
  const visibility = {
    visibilityState: 'hidden',
    addEventListener(type, fn) { assert.equal(type, 'visibilitychange'); listener = fn; },
    removeEventListener(type, fn) { assert.equal(type, 'visibilitychange'); removedListener = fn; },
  };
  let ticks = 0;
  const stop = subscribeCountdownClock(scheduler, visibility, () => ticks++);
  assert.equal(ticks, 1);
  callback();
  assert.equal(ticks, 2);
  listener();
  assert.equal(ticks, 2);
  visibility.visibilityState = 'visible';
  listener();
  assert.equal(ticks, 3);
  stop();
  assert.equal(clearedId, 1);
  assert.equal(removedListener, listener);
});

test('duration presets and custom values enforce the backend 5–1440 minute contract', () => {
  assert.deepEqual(MAINTENANCE_DURATION_PRESETS, [15, 30, 60, 120]);
  for (const value of ['5', '15', '30', '60', '120', '1440']) {
    assert.deepEqual(validateMaintenanceDurationInput(value), { valid: true, minutes: Number(value) });
  }
  assert.deepEqual(validateMaintenanceDurationInput(''), { valid: true, minutes: null });
  for (const value of ['4', '1441', '0', '-5', '12.5', 'NaN', 'Infinity', 'abc']) {
    assert.equal(validateMaintenanceDurationInput(value).valid, false, value);
  }
});

test('settings submit only explicit duration updates and preserve active ETA for message-only saves', async () => {
  const source = await readFile(new URL('../src/pages/SettingsPage.tsx', import.meta.url), 'utf8');
  assert.match(source, /durationMinutes: duration\.minutes/);
  assert.match(source, /enabled && duration\.minutes !== null/);
  assert.match(source, /During active maintenance, a blank value keeps the current estimate\./);
  assert.match(source, /estimatedEndAt/);
  assert.match(source, /timeZone: 'Asia\/Colombo'/);
  assert.ok(source.includes("setMaintenanceDurationDraft('')"));
});

test('activation requires explicit operational confirmation and keeps the reminder honest', async () => {
  const source = await readFile(new URL('../src/pages/SettingsPage.tsx', import.meta.url), 'utf8');
  assert.match(source, /Before enabling maintenance, confirm that all users have finished their work and no business operations are currently running\./);
  assert.match(source, /This is an operational reminder only/);
  assert.match(source, /Confirm and enable/);
});

test('maintenance page exposes non-live countdown, expiry and unavailable ETA states with reduced motion', async () => {
  const page = await readFile(new URL('../src/pages/MaintenancePage.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/pages/MaintenancePage.css', import.meta.url), 'utf8');
  assert.match(page, /role="timer" aria-live="off"/);
  assert.match(page, /Maintenance is taking a little longer than expected\./);
  assert.match(page, /Thank you for your patience\./);
  assert.match(page, /Estimated completion time is currently unavailable\./);
  assert.match(page, /aria-valuenow={Math\.round\(progress\)\}/);
  assert.match(page, /aria-hidden="true"/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /maintenance-countdown-unit/);
});
