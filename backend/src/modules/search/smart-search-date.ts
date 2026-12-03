const TIME_ZONE = 'Asia/Colombo';

/** Convert a validated local calendar midnight to an absolute instant without using host timezone. */
export function colomboMidnightUtc(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const targetWallClock = new Date(0);
  targetWallClock.setUTCHours(0, 0, 0, 0);
  targetWallClock.setUTCFullYear(year, month - 1, day);
  const targetMillis = targetWallClock.getTime();
  let candidate = targetMillis;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(({ type, value }) => [type, value]));
    const represented = new Date(0);
    represented.setUTCHours(Number(parts.hour), Number(parts.minute), Number(parts.second), 0);
    represented.setUTCFullYear(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
    const next = targetMillis - (represented.getTime() - candidate);
    if (next === candidate) break;
    candidate = next;
  }
  return new Date(candidate);
}
