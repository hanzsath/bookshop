import type { ReactNode } from 'react';

export type DashboardRange = 'today' | 'this_week' | 'this_month' | 'custom';

export function DashboardMetric({
  label,
  value,
  hint,
  tone = 'blue',
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'blue' | 'green' | 'amber' | 'violet';
}) {
  return (
    <article className={`dashboard-metric dashboard-metric-${tone}`}>
      <p className="dashboard-eyebrow">{label}</p>
      <p className="dashboard-metric-value">{value}</p>
      {hint && <p className="dashboard-metric-hint">{hint}</p>}
    </article>
  );
}

export function DashboardPanel({ title, description, action, children }: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="dashboard-panel">
      <div className="dashboard-panel-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DashboardRangeFilter({ range, from, to, onRange, onFrom, onTo }: {
  range: DashboardRange;
  from: string;
  to: string;
  onRange: (range: DashboardRange) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return (
    <div className="dashboard-filter" aria-label="Dashboard date range">
      <label className="dashboard-range-select">
        <span className="sr-only">Date range</span>
        <select value={range} onChange={(event) => onRange(event.target.value as DashboardRange)}>
          <option value="today">Today</option>
          <option value="this_week">This Week</option>
          <option value="this_month">This Month</option>
          <option value="custom">Custom Range</option>
        </select>
      </label>
      {range === 'custom' && (
        <div className="dashboard-custom-dates">
          <label>From <input type="date" value={from} onChange={(event) => onFrom(event.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(event) => onTo(event.target.value)} /></label>
        </div>
      )}
    </div>
  );
}

export function DashboardBars({
  title,
  data,
  label,
  value,
  formatValue = (number) => number.toLocaleString(),
  color = 'var(--color-primary)',
}: {
  title: string;
  data: Array<Record<string, string | number>>;
  label: string;
  value: string;
  formatValue?: (value: number) => string;
  color?: string;
}) {
  const numbers = data.map((row) => Number(row[value]) || 0);
  const max = Math.max(1, ...numbers);
  const width = Math.max(360, data.length * 36);
  const slot = width / Math.max(1, data.length);

  return (
    <div className="dashboard-chart">
      <h3>{title}</h3>
      {data.length === 0 || numbers.every((number) => number === 0) ? (
        <p className="dashboard-chart-empty">No sales recorded in this period.</p>
      ) : (
        <div className="dashboard-chart-scroll">
          <svg
            role="img"
            aria-label={`${title}: ${data.map((row, index) => `${row[label]}, ${formatValue(numbers[index])}`).join('; ')}`}
            viewBox={`0 0 ${width} 190`}
            preserveAspectRatio="none"
          >
            <line x1="0" y1="154" x2={width} y2="154" className="dashboard-chart-axis" />
            {data.map((row, index) => {
              const barHeight = Math.max(numbers[index] ? 3 : 0, (numbers[index] / max) * 126);
              const x = index * slot + slot * 0.22;
              const barWidth = slot * 0.56;
              const text = String(row[label]);
              return (
                <g key={`${text}-${index}`}>
                  <rect x={x} y={154 - barHeight} width={barWidth} height={barHeight} rx="4" fill={color} className="dashboard-chart-bar">
                    <title>{`${text}: ${formatValue(numbers[index])}`}</title>
                  </rect>
                  {(data.length < 10 || index % Math.ceil(data.length / 8) === 0 || index === data.length - 1) && (
                    <text x={index * slot + slot / 2} y="176" textAnchor="middle" className="dashboard-chart-label">{text}</text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

export function DashboardEmpty({ message }: { message: string }) {
  return <div className="dashboard-empty">{message}</div>;
}
