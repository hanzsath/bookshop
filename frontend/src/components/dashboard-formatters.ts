export function formatDashboardAxisLabel(value: string, allValues: string[]): string {
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const years = new Set(allValues.filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry)).map((entry) => entry.slice(0, 4)));
  const date = new Date(`${value}T12:00:00+05:30`);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo', day: '2-digit', month: 'short', ...(years.size > 1 ? { year: '2-digit' as const } : {}),
  }).format(date);
}

export function formatDashboardTooltipDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium' })
    .format(new Date(`${value}T12:00:00+05:30`));
}
