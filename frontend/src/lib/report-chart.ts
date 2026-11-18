export type ReportChartGrouping = 'day' | 'week' | 'month';

export interface ReportChartTick {
  fraction: number;
  value: number;
  y: number;
}

export function reportChartTicks(
  min: number,
  max: number,
  top: number,
  height: number,
  bottom: number,
): ReportChartTick[] {
  const flat = min === max;
  const span = max - min || 1;
  const fractions = flat ? [0.5] : [0, 0.25, 0.5, 0.75, 1];
  return fractions.map((fraction) => ({
    fraction,
    value: flat ? min : min + span * fraction,
    y: flat
      ? top + (height - top - bottom) / 2
      : top + (1 - fraction) * (height - top - bottom),
  }));
}

export function formatReportTrendPeriod(period: string, grouping: ReportChartGrouping): string {
  const date = new Date(`${period}T00:00:00`);
  if (Number.isNaN(date.getTime())) return period;
  return date.toLocaleDateString(undefined, grouping === 'month'
    ? { month: 'short', year: '2-digit' }
    : { day: 'numeric', month: 'short' });
}

export function formatReportAxisMoney(value: number): string {
  const amount = new Intl.NumberFormat('en-LK', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
  return `Rs ${amount}`;
}
