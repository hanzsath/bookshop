import { z } from 'zod';

export const DashboardPeriodObjectSchema = z.object({
  range: z.enum(['last_3_months', 'today', 'this_week', 'this_month', 'custom']).default('last_3_months'),
  from: z.string().optional(),
  to: z.string().optional(),
}).strict();

type DashboardPeriodInput = z.output<typeof DashboardPeriodObjectSchema>;

export function validateDashboardPeriod(value: DashboardPeriodInput, context: z.RefinementCtx) {
  if (value.range === 'custom') {
    if (!value.from || !value.to || !isValidDate(value.from) || !isValidDate(value.to)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'Custom range requires valid start and end dates.' });
      return;
    }
    if (value.from > value.to) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'Start date cannot be after end date.' });
      return;
    }
    const spanDays = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000;
    if (spanDays > 365) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'Custom dashboard ranges cannot exceed 366 days.' });
    }
  } else if (value.from || value.to) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['range'], message: 'Dates are accepted only for a custom range.' });
  }
}

export const DashboardPeriodSchema = DashboardPeriodObjectSchema.superRefine(validateDashboardPeriod);

export type DashboardPeriodQuery = z.infer<typeof DashboardPeriodSchema>;

export interface ResolvedDashboardPeriod {
  range: DashboardPeriodQuery['range'];
  label: string;
  from: string;
  to: string;
  startInclusive: Date;
  endExclusive: Date;
  timezone: 'Asia/Colombo';
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function colomboDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(date: string, amount: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export function colomboMidnightUtc(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 330 * 60_000);
}

export function resolveDashboardPeriod(
  query: DashboardPeriodQuery,
  now = new Date(),
): ResolvedDashboardPeriod {
  const today = colomboDate(now);
  let from: string;
  let to: string;
  if (query.range === 'custom') {
    from = query.from!;
    to = query.to!;
  } else if (query.range === 'today') {
    from = today;
    to = today;
  } else if (query.range === 'this_week') {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const sinceMonday = (weekday + 6) % 7;
    from = addDays(today, -sinceMonday);
    to = addDays(from, 6);
  } else if (query.range === 'last_3_months') {
    const currentMonthStart = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    const firstMonthStart = new Date(currentMonthStart);
    firstMonthStart.setUTCMonth(firstMonthStart.getUTCMonth() - 2);
    from = firstMonthStart.toISOString().slice(0, 10);
    const nextMonthStart = new Date(currentMonthStart);
    nextMonthStart.setUTCMonth(nextMonthStart.getUTCMonth() + 1);
    to = addDays(nextMonthStart.toISOString().slice(0, 10), -1);
  } else {
    from = `${today.slice(0, 7)}-01`;
    const nextMonth = new Date(`${from}T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    to = addDays(nextMonth.toISOString().slice(0, 10), -1);
  }

  const labels = {
    last_3_months: 'Last 3 Months',
    today: 'Today',
    this_week: 'This Week',
    this_month: 'This Month',
    custom: 'Custom Range',
  };
  return {
    range: query.range,
    label: labels[query.range],
    from,
    to,
    startInclusive: colomboMidnightUtc(from),
    endExclusive: colomboMidnightUtc(addDays(to, 1)),
    timezone: 'Asia/Colombo',
  };
}

/** Limit activity queries and completed date series to dates observed as of `now`. */
export function observedDashboardEnd(
  period: ResolvedDashboardPeriod,
  now = new Date(),
): { to: string; endExclusive: Date } {
  const today = colomboDate(now);
  const to = period.to > today ? today : period.to;
  return { to, endExclusive: colomboMidnightUtc(addDays(to, 1)) };
}
