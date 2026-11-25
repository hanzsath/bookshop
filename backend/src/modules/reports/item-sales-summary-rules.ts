import { z } from 'zod';

export const ItemSalesSummaryQuerySchema = z.object({
  preset: z.enum(['all_time', 'today', 'this_month', 'custom']).default('all_time'),
  from: z.string().optional(),
  to: z.string().optional(),
  companyIds: z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value === '' ? [] : value.split(',');
    return value;
  }, z.array(z.string().uuid()).max(500).optional()),
  itemSearch: z.string().trim().max(100).default(''),
}).strict().superRefine((value, context) => {
  const hasFrom = Boolean(value.from);
  const hasTo = Boolean(value.to);
  if (value.preset === 'custom') {
    if (!hasFrom || !hasTo || !isValidDate(value.from!) || !isValidDate(value.to!)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'Custom range requires valid start and end dates.' });
    } else if (value.from! > value.to!) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'Start date cannot be after end date.' });
    }
  } else if (hasFrom || hasTo) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['preset'], message: 'Date values are accepted only for a custom range.' });
  }
});

export type ItemSalesSummaryQuery = z.infer<typeof ItemSalesSummaryQuerySchema>;

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function colomboDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function colomboMidnightUtc(date: string): Date {
  // Sri Lanka uses UTC+05:30 and does not observe daylight saving time.
  return new Date(new Date(`${date}T00:00:00.000Z`).getTime() - 330 * 60_000);
}

export interface ItemSalesSummaryPeriod {
  preset: ItemSalesSummaryQuery['preset'];
  label: string;
  from: string | null;
  to: string | null;
  startInclusive: Date | null;
  endExclusive: Date | null;
}

export function resolveItemSalesSummaryPeriod(
  query: ItemSalesSummaryQuery,
  now = new Date(),
): ItemSalesSummaryPeriod {
  if (query.preset === 'all_time') {
    return { preset: query.preset, label: 'All Time', from: null, to: null, startInclusive: null, endExclusive: null };
  }

  let from: string;
  let to: string;
  if (query.preset === 'custom') {
    from = query.from!;
    to = query.to!;
  } else if (query.preset === 'today') {
    from = colomboDate(now);
    to = from;
  } else {
    const today = colomboDate(now);
    from = `${today.slice(0, 7)}-01`;
    const firstOfNextMonth = new Date(`${from}T00:00:00.000Z`);
    firstOfNextMonth.setUTCMonth(firstOfNextMonth.getUTCMonth() + 1);
    to = addCalendarDays(firstOfNextMonth.toISOString().slice(0, 10), -1);
  }

  return {
    preset: query.preset,
    label: query.preset === 'today' ? 'Today' : query.preset === 'this_month' ? 'This Month' : 'Custom Range',
    from,
    to,
    startInclusive: colomboMidnightUtc(from),
    endExclusive: colomboMidnightUtc(addCalendarDays(to, 1)),
  };
}

export const ITEM_SALES_SUMMARY_MAX_CELLS = 100_000;
export const ITEM_SALES_SUMMARY_MAX_ROWS = 5_000;

export function assertMatrixWithinLimits(companyCount: number, itemCount: number): void {
  if (companyCount > ITEM_SALES_SUMMARY_MAX_ROWS || itemCount > ITEM_SALES_SUMMARY_MAX_ROWS || companyCount * itemCount > ITEM_SALES_SUMMARY_MAX_CELLS) {
    throw Object.assign(new Error('This report is too large to render safely. Narrow the date range or search for fewer companies or items.'), { status: 413 });
  }
}

export function itemSalesSummaryRoleAllowed(role: unknown): boolean {
  return role === 'superadmin' || role === 'admin';
}
