import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatDashboardAxisLabel } from './dashboard-formatters';

export type DashboardRange = 'last_3_months' | 'today' | 'this_week' | 'this_month' | 'custom';

export function DashboardMetric({ label, value, hint, tone = 'blue', icon }: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'blue' | 'green' | 'amber' | 'violet' | 'teal' | 'indigo';
  icon?: ReactNode;
}) {
  return <article className={`dashboard-metric dashboard-metric-${tone}`}>
    {icon && <span className="dashboard-metric-icon" aria-hidden="true">{icon}</span>}
    <p className="dashboard-eyebrow">{label}</p>
    <p className="dashboard-metric-value">{value}</p>
    {hint && <p className="dashboard-metric-hint">{hint}</p>}
  </article>;
}

export function DashboardPanel({ title, description, action, children, className = '' }: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return <section className={`dashboard-panel ${className}`}>
    <div className="dashboard-panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
    {children}
  </section>;
}

export function DashboardRangeFilter({ range, from, to, onRange, onFrom, onTo }: {
  range: DashboardRange;
  from: string;
  to: string;
  onRange: (range: DashboardRange) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return <div className="dashboard-filter" role="group" aria-label="Dashboard date range">
    <label className="dashboard-range-select"><span className="sr-only">Date range</span>
      <select value={range} onChange={(event) => onRange(event.target.value as DashboardRange)}>
        <option value="last_3_months">Last 3 Months</option><option value="today">Today</option><option value="this_week">This Week</option><option value="this_month">This Month</option><option value="custom">Custom Range</option>
      </select>
    </label>
    {range === 'custom' && <div className="dashboard-custom-dates">
      <label>From <input type="date" value={from} onChange={(event) => onFrom(event.target.value)} /></label>
      <label>To <input type="date" value={to} onChange={(event) => onTo(event.target.value)} /></label>
    </div>}
  </div>;
}

export function DashboardBars({ title, data, label, value, formatValue = (number) => number.toLocaleString(), formatAxisValue, color = '#5267E8', variant = 'bar', tooltipLabel }: {
  title: string;
  data: Array<Record<string, string | number>>;
  label: string;
  value: string;
  formatValue?: (value: number) => string;
  formatAxisValue?: (value: number) => string;
  color?: string;
  variant?: 'bar' | 'line';
  tooltipLabel?: (row: Record<string, string | number>) => string;
}) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    const measureWidth = () => Math.max(280, Math.floor(element.getBoundingClientRect().width));
    setWidth(measureWidth());
    let resizeTimeout: number | undefined;
    const observer = new ResizeObserver(() => {
      // The sidebar animates width; let the SVG scale during that short transition,
      // then rebuild its geometry once the available layout width has settled.
      window.clearTimeout(resizeTimeout);
      resizeTimeout = window.setTimeout(() => {
        const nextWidth = measureWidth();
        setWidth((current) => current === nextWidth ? current : nextWidth);
      }, 100);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(resizeTimeout);
    };
  }, []);

  const values = data.map((row) => Math.max(0, Number(row[value]) || 0));
  const maxValue = Math.max(1, ...values);
  const maxScale = Math.ceil(maxValue / 4) * 4 || 4;
  const labels = data.map((row) => String(row[label] ?? ''));
  const shownLabelIndexes = labels.length <= 8
    ? labels.map((_, index) => index)
    : labels.map((_, index) => index).filter((index) => index % Math.ceil(labels.length / 7) === 0 || index === labels.length - 1);
  const height = 250;
  const left = formatAxisValue ? 72 : 44;
  const right = 10;
  const top = 14;
  const bottom = 54;
  const plotBottom = height - bottom;
  const plotHeight = plotBottom - top;
  const plotWidth = width - left - right;
  const slot = plotWidth / Math.max(1, data.length);
  const pointX = (index: number) => left + slot * (index + 0.5);
  const pointY = (number: number) => plotBottom - (number / maxScale) * plotHeight;
  const path = values.map((number, index) => `${index === 0 ? 'M' : 'L'} ${pointX(index)} ${pointY(number)}`).join(' ');
  const area = values.length ? `${path} L ${pointX(values.length - 1)} ${plotBottom} L ${pointX(0)} ${plotBottom} Z` : '';
  const hasSales = values.some((number) => number > 0);

  return <div className={`dashboard-chart dashboard-chart-${variant}`} role="group" aria-label={`${title} chart`}>
    <h3>{title}</h3>
    {data.length === 0 ? <p className="dashboard-chart-empty">No activity is available for this period.</p> : <div className="dashboard-chart-visual" ref={chartRef}>
      {!hasSales && <span className="dashboard-chart-no-sales" role="status">No sales recorded in this period</span>}
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" role="img"
        aria-label={`${title}: ${data.map((row, index) => `${tooltipLabel?.(row) ?? labels[index]}, ${formatValue(values[index])}`).join('; ')}`}>
        {[0, 1, 2, 3, 4].map((tick) => {
          const tickValue = maxScale * (tick / 4);
          const y = pointY(tickValue);
          return <g key={tick} aria-hidden="true">
            <line x1={left} y1={y} x2={width - right} y2={y} className={tick === 0 ? 'dashboard-chart-zero' : 'dashboard-chart-grid'} />
            <text x={left - 9} y={y + 4} textAnchor="end" className="dashboard-chart-y-label">{formatAxisValue?.(tickValue) ?? Math.round(tickValue).toLocaleString()}</text>
          </g>;
        })}
        {variant === 'line' && values.length > 1 && <path d={area} className="dashboard-chart-area" style={{ fill: color }} />}
        {variant === 'line' && values.length > 1 && <path d={path} className="dashboard-chart-line" style={{ stroke: color }} />}
        {variant === 'bar' && data.map((row, index) => {
          const barWidth = Math.min(34, Math.max(4, slot * 0.58));
          const barHeight = values[index] === 0 ? 0 : Math.max(2.5, (values[index] / maxScale) * plotHeight);
          const fullLabel = tooltipLabel?.(row) ?? labels[index];
          return <rect key={`${labels[index]}-${index}`} x={pointX(index) - barWidth / 2} y={plotBottom - barHeight} width={barWidth} height={barHeight} rx="4" fill={color} className="dashboard-chart-bar" tabIndex={0} aria-label={`${fullLabel}: ${formatValue(values[index])}`}>
            <title>{`${fullLabel}: ${formatValue(values[index])}`}</title>
          </rect>;
        })}
        {variant === 'line' && data.map((row, index) => {
          const fullLabel = tooltipLabel?.(row) ?? labels[index];
          return <circle key={`${labels[index]}-${index}`} cx={pointX(index)} cy={pointY(values[index])} r="3.5" fill={color} className="dashboard-chart-point" tabIndex={0} aria-label={`${fullLabel}: ${formatValue(values[index])}`}>
            <title>{`${fullLabel}: ${formatValue(values[index])}`}</title>
          </circle>;
        })}
        {shownLabelIndexes.map((index) => <text key={`label-${index}`} x={pointX(index)} y={height - 20} textAnchor="middle" className="dashboard-chart-x-label" aria-hidden="true">
          {formatDashboardAxisLabel(labels[index], labels)}
        </text>)}
      </svg>
    </div>}
  </div>;
}

export function DashboardEmpty({ message }: { message: string }) { return <div className="dashboard-empty">{message}</div>; }
