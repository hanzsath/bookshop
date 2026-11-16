export type ReportGrouping = 'day' | 'week' | 'month';

function utcDateString(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function reportBucketRange(
  period: string,
  grouping: ReportGrouping,
  from: string,
  to: string,
): [string, string] {
  const start = new Date(`${period}T00:00:00.000Z`);
  const end = new Date(start);
  if (grouping === 'week') end.setUTCDate(end.getUTCDate() + 6);
  if (grouping === 'month') end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const bucketStart = utcDateString(start);
  const bucketEnd = utcDateString(end);
  return [bucketStart < from ? from : bucketStart, bucketEnd > to ? to : bucketEnd];
}
