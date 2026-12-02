import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import { IconBox, IconBuilding, IconReceipt, IconTrendUp, IconUsers, IconWarning } from '../components/icons';
import { formatDashboardTooltipDate } from '../components/dashboard-formatters';
import {
  DashboardBars,
  DashboardEmpty,
  DashboardMetric,
  DashboardPanel,
  DashboardRangeFilter,
  type DashboardRange,
} from '../components/DashboardAnalytics';
import './DashboardPage.css';

interface PeriodState {
  range: DashboardRange;
  from: string;
  to: string;
}

interface OperationalDashboard {
  period: { label: string; from: string; to: string; timezone: string };
  personal: {
    completedSalesToday: number;
    completedSalesThisWeek: number;
    completedSalesInPeriod: number;
    uniqueStudentsServedInPeriod: number;
    hourlyActivity: Array<{ hour: number; salesCount: number }>;
    mondayToSunday: Array<{ date: string; salesCount: number }>;
    firstSaleAt: string | null;
    lastSaleAt: string | null;
    distinctSalesHours: number;
  };
  companyTotals: { completedSales: number; uniqueStudentsServed: number };
  recentSales: Array<{
    id: string;
    saleNumber: string;
    completedAt: string | null;
    studentNumber: string;
    companyName: string;
  }>;
  inventoryAttention: number | null;
}

interface SuperadminDashboard {
  period: { label: string; from: string; to: string; timezone: string };
  metrics: {
    completedSales: number;
    voidedSales: number;
    registeredStudents: number;
    uniqueStudentsServed: number;
    completedRevenue: number;
    activeSellers: number;
    companies: number;
    inventoryAttention: number;
  };
  hourlyActivity: Array<{ hour: number; salesCount: number }>;
  dailyTrend: Array<{ date: string; salesCount: number; revenue: number }>;
  weeklyTrend: Array<{ date: string; salesCount: number; revenue: number }>;
  userPerformance: Array<{ userId: string | null; displayName: string; salesCount: number; revenue: number }>;
  userPerformanceHasMore: boolean;
  selectedUserDailyActivity: Array<{ date: string; salesCount: number }> | null;
  companyPerformance: Array<{ companyId: string; companyName: string; salesCount: number; revenue: number }>;
  companyPerformanceHasMore: boolean;
}

function colomboToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function useDashboardPeriod(): [PeriodState, (next: Partial<PeriodState>) => void] {
  const [period, setPeriod] = useState<PeriodState>(() => ({ range: 'last_3_months', from: '', to: colomboToday() }));
  return [period, (next) => setPeriod((current) => ({ ...current, ...next }))];
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-LK');
}

function formatCurrency(value: number): string {
  return `Rs ${value.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateTime(value: string | null): string {
  if (!value) return 'No completed sales in this period';
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}

function formatCurrencyAxis(value: number): string {
  if (value >= 1_000_000) return `Rs ${(value / 1_000_000).toLocaleString('en-LK', { maximumFractionDigits: 1 })}M`;
  if (value >= 1_000) return `Rs ${(value / 1_000).toLocaleString('en-LK', { maximumFractionDigits: 0 })}K`;
  return `Rs ${Math.round(value).toLocaleString('en-LK')}`;
}

function dashboardQuery(period: PeriodState, extra?: Record<string, string>): string {
  const params = new URLSearchParams({ range: period.range, ...extra });
  if (period.range === 'custom') {
    params.set('from', period.from);
    params.set('to', period.to);
  }
  return params.toString();
}

function useDashboardRequest<T>(path: string, enabled: boolean, refresh: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    if (!enabled) {
      setLoading(false);
      return () => { cancelled = true; };
    }
    setLoading(true);
    setError(false);
    api.get<T>(path, { signal: controller.signal }).then((value) => {
      if (!cancelled) { setData(value); setLastUpdated(new Date()); }
    }).catch(() => {
      if (!cancelled) setError(true);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [path, enabled, refresh]);

  return { data, loading, error, lastUpdated };
}

function DashboardLoading({ metrics = 8, charts = 4 }: { metrics?: number; charts?: number }) {
  return <div className="dashboard-loading" role="status" aria-label="Loading dashboard analytics">
    <div className={`dashboard-metric-grid ${metrics === 8 ? 'dashboard-command-metrics' : ''}`}>{Array.from({ length: metrics }, (_, index) => <div className="dashboard-skeleton dashboard-skeleton-metric" key={index} />)}</div>
    <div className="dashboard-grid-two">{Array.from({ length: charts }, (_, index) => <div className="dashboard-skeleton dashboard-skeleton-chart" key={index} />)}</div>
  </div>;
}

function DashboardFailure({ retry }: { retry: () => void }) {
  return (
    <div className="dashboard-state dashboard-state-error" role="alert">
      <p>Dashboard analytics could not be loaded.</p>
      <button className="btn-secondary btn-sm" type="button" onClick={retry}>Try again</button>
    </div>
  );
}

function PeriodControls({ period, update }: { period: PeriodState; update: (next: Partial<PeriodState>) => void }) {
  const invalidCustom = period.range === 'custom' && (!period.from || !period.to || period.from > period.to);
  return (
    <div>
      <DashboardRangeFilter
        range={period.range}
        from={period.from}
        to={period.to}
        onRange={(range) => update({ range })}
        onFrom={(from) => update({ from })}
        onTo={(to) => update({ to })}
      />
      {invalidCustom && <p className="dashboard-filter-error" role="status">Choose a valid start and end date.</p>}
    </div>
  );
}

function DashboardToolbar({ period, update, lastUpdated, loading, refresh, global }: {
  period: PeriodState;
  update: (next: Partial<PeriodState>) => void;
  lastUpdated: Date | null;
  loading: boolean;
  refresh: () => void;
  global: boolean;
}) {
  const updatedLabel = lastUpdated ? new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(lastUpdated) : 'Waiting for first update';
  return <div className="dashboard-toolbar">
    <p className="dashboard-period-note">{global ? 'Global Superadmin view · all companies · reporting uses Asia/Colombo dates.' : 'Operational view · permitted company workspace · reporting uses Asia/Colombo dates.'}</p>
    <div className="dashboard-toolbar-actions"><PeriodControls period={period} update={update} />
      <button className="dashboard-refresh" type="button" onClick={refresh} disabled={loading} aria-label="Refresh dashboard">{loading ? 'Updating…' : '↻ Refresh'}</button>
      <span className="dashboard-last-updated">Updated {updatedLabel}</span>
    </div>
  </div>;
}

function DashboardRefreshState({ loading, error, hasData, retry }: { loading: boolean; error: boolean; hasData: boolean; retry: () => void }) {
  if (loading && hasData) return <div className="dashboard-refresh-state" role="status">Updating this reporting period. Showing the most recently loaded data until it finishes.</div>;
  if (error && hasData) return <div className="dashboard-refresh-state dashboard-refresh-error" role="alert">Could not refresh. Showing the most recently loaded data. <button type="button" onClick={retry}>Try again</button></div>;
  return null;
}

function metricInitials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
}

function OperationalDashboard() {
  const { user } = useAuth();
  const [period, updatePeriod] = useDashboardPeriod();
  const [refresh, setRefresh] = useState(0);
  const enabled = period.range !== 'custom' || Boolean(period.from && period.to && period.from <= period.to);
  const path = `/dashboard/operational?${dashboardQuery(period)}`;
  const { data, loading, error, lastUpdated } = useDashboardRequest<OperationalDashboard>(path, enabled, refresh);

  return (
    <div className="dashboard-page">
      <div className="dashboard-heading"><PageHeader title="Operations Overview" subtitle={`Welcome${user?.displayName ? `, ${user.displayName}` : ''}`} /><span className="dashboard-context-pill">Operations · permitted companies</span></div>
      <DashboardToolbar period={period} update={updatePeriod} lastUpdated={lastUpdated} loading={loading} refresh={() => setRefresh((n) => n + 1)} global={false} />
      {!enabled ? null : loading && !data ? <DashboardLoading metrics={4} charts={2} /> : error && !data ? <DashboardFailure retry={() => setRefresh((n) => n + 1)} /> : data ? (
        <>
          <DashboardRefreshState loading={loading} error={error} hasData={Boolean(data)} retry={() => setRefresh((n) => n + 1)} />
          <section className="dashboard-metric-grid" aria-label="Operational metrics">
            <DashboardMetric label="My sales today" value={formatNumber(data.personal.completedSalesToday)} hint="Completed bills" icon={<IconReceipt size={16} />} />
            <DashboardMetric label="My sales this week" value={formatNumber(data.personal.completedSalesThisWeek)} hint="Monday–Sunday" tone="green" icon={<IconTrendUp size={16} />} />
            <DashboardMetric label="Company sales" value={formatNumber(data.companyTotals.completedSales)} hint={data.period.label} tone="violet" icon={<IconBuilding size={16} />} />
            <DashboardMetric label="Students served" value={formatNumber(data.companyTotals.uniqueStudentsServed)} hint="Unique students · permitted companies" tone="amber" icon={<IconUsers size={16} />} />
          </section>

          <div className="dashboard-grid-two">
            <DashboardPanel title="My hourly activity" description={`Completed sales · ${data.period.label}`}>
              <DashboardBars title="Sales by hour" data={data.personal.hourlyActivity.map((row) => ({ ...row, hour: `${String(row.hour).padStart(2, '0')}:00` }))} label="hour" value="salesCount" color="#5267E8" />
            </DashboardPanel>
            <DashboardPanel title="My weekly trend" description="Monday through Sunday · completed bills">
              <DashboardBars title="Monday–Sunday sales" data={data.personal.mondayToSunday.map((row) => ({ ...row, fullDate: row.date, date: new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', weekday: 'short' }).format(new Date(`${row.date}T12:00:00+05:30`)) }))} label="date" value="salesCount" color="#16836A" tooltipLabel={(row) => formatDashboardTooltipDate(String(row.fullDate))} />
            </DashboardPanel>
          </div>

          <section className="dashboard-activity-strip" aria-label="Personal sales activity">
            <div><span>First recorded sale</span><strong>{formatDateTime(data.personal.firstSaleAt)}</strong></div>
            <div><span>Last recorded sale</span><strong>{formatDateTime(data.personal.lastSaleAt)}</strong></div>
            <div><span>Distinct hours with sales</span><strong>{formatNumber(data.personal.distinctSalesHours)}</strong></div>
            <div><span>My completed sales in period</span><strong>{formatNumber(data.personal.completedSalesInPeriod)}</strong></div>
          </section>

          {data.inventoryAttention !== null && (
            <DashboardMetric label="Inventory attention" value={formatNumber(data.inventoryAttention)} hint="Unread unresolved stock alerts" tone="amber" icon={<IconWarning size={16} />} />
          )}

          <DashboardPanel title="Recent authorized sales" description="Recent completed bills from companies you can access. Totals and prices are intentionally omitted.">
            {data.recentSales.length === 0 ? <DashboardEmpty message="No completed sales in this period." /> : (
              <div className="dashboard-table-wrap"><table className="dashboard-table">
                <thead><tr><th>Bill</th><th>Student No.</th><th>Company</th><th>Completed</th><th><span className="sr-only">Open bill</span></th></tr></thead>
                <tbody>{data.recentSales.map((sale) => <tr key={sale.id}>
                  <td><Link to={`/sales/${sale.id}`}>{sale.saleNumber}</Link></td>
                  <td className="font-mono">{sale.studentNumber}</td>
                  <td>{sale.companyName}</td>
                  <td>{formatDateTime(sale.completedAt)}</td>
                  <td><Link aria-label={`Open bill ${sale.saleNumber}`} to={`/sales/${sale.id}`}>View</Link></td>
                </tr>)}</tbody>
              </table></div>
            )}
          </DashboardPanel>
        </>
      ) : null}
    </div>
  );
}

function SuperadminDashboard() {
  const [period, updatePeriod] = useDashboardPeriod();
  const [selectedUserId, setSelectedUserId] = useState('');
  const [sellerOffset, setSellerOffset] = useState(0);
  const [companyOffset, setCompanyOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const enabled = period.range !== 'custom' || Boolean(period.from && period.to && period.from <= period.to);
  const path = useMemo(() => `/dashboard/command-center?${dashboardQuery(period, {
    ...(selectedUserId ? { dailyUserId: selectedUserId } : {}),
    sellerOffset: String(sellerOffset),
    companyOffset: String(companyOffset),
  })}`, [period, selectedUserId, sellerOffset, companyOffset]);
  const { data, loading, error, lastUpdated } = useDashboardRequest<SuperadminDashboard>(path, enabled, refresh);

  return (
    <div className="dashboard-page">
      <div className="dashboard-heading"><PageHeader title="Command Center" subtitle="Monitor business performance and operational activity." /><span className="dashboard-context-pill dashboard-context-global">Global · all companies</span></div>
      <DashboardToolbar period={period} update={(next) => { updatePeriod(next); setSellerOffset(0); setCompanyOffset(0); setSelectedUserId(''); }} lastUpdated={lastUpdated} loading={loading} refresh={() => setRefresh((n) => n + 1)} global />
      {!enabled ? null : loading && !data ? <DashboardLoading /> : error && !data ? <DashboardFailure retry={() => setRefresh((n) => n + 1)} /> : data ? (
        <>
          <DashboardRefreshState loading={loading} error={error} hasData={Boolean(data)} retry={() => setRefresh((n) => n + 1)} />
          <section className="dashboard-metric-grid dashboard-command-metrics" aria-label="Global business metrics">
            <DashboardMetric label="Completed sales" value={formatNumber(data.metrics.completedSales)} hint={data.period.label} icon={<IconReceipt size={16} />} />
            <DashboardMetric label="Voided sales" value={formatNumber(data.metrics.voidedSales)} hint="Voided in selected period" tone="amber" icon={<IconWarning size={16} />} />
            <DashboardMetric label="Registered students" value={formatNumber(data.metrics.registeredStudents)} hint="All student records" tone="violet" icon={<IconUsers size={16} />} />
            <DashboardMetric label="Students served" value={formatNumber(data.metrics.uniqueStudentsServed)} hint="Unique students in completed sales" tone="teal" icon={<IconUsers size={16} />} />
            <DashboardMetric label="Completed revenue" value={formatCurrency(data.metrics.completedRevenue)} hint="Current saved sale totals" tone="green" icon={<IconTrendUp size={16} />} />
            <DashboardMetric label="Active sellers" value={formatNumber(data.metrics.activeSellers)} hint="Distinct original sale creators" tone="indigo" icon={<IconUsers size={16} />} />
            <DashboardMetric label="Active companies" value={formatNumber(data.metrics.companies)} hint="Current active companies" tone="violet" icon={<IconBuilding size={16} />} />
            <DashboardMetric label="Inventory alerts" value={formatNumber(data.metrics.inventoryAttention)} hint="Unread unresolved alerts" tone="amber" icon={<IconBox size={16} />} />
          </section>

          <div className="dashboard-grid-two">
            <DashboardPanel title="Sales activity by hour" description="Completed bills in the selected period">
              <DashboardBars title="Sales by hour" data={data.hourlyActivity.map((row) => ({ ...row, hour: `${String(row.hour).padStart(2, '0')}:00` }))} label="hour" value="salesCount" />
            </DashboardPanel>
            <DashboardPanel title="Daily sales trend" description="Completed count and current revenue">
              <DashboardBars title="Completed sales by day" data={data.dailyTrend} label="date" value="salesCount" color="#16836A" variant="line" tooltipLabel={(row) => formatDashboardTooltipDate(String(row.date))} />
            </DashboardPanel>
            <DashboardPanel title="Weekly sales trend" description="Weeks begin Monday in Asia/Colombo">
              <DashboardBars title="Completed sales by week" data={data.weeklyTrend} label="date" value="salesCount" color="#7664C8" tooltipLabel={(row) => {
                const start = new Date(`${String(row.date)}T12:00:00+05:30`);
                const endDate = new Date(start.getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
                return `${formatDashboardTooltipDate(String(row.date))} – ${formatDashboardTooltipDate(endDate)}`;
              }} />
            </DashboardPanel>
            <DashboardPanel title="Revenue trend" description="Current saved totals for completed sales">
              <DashboardBars title="Revenue by day" data={data.dailyTrend} label="date" value="revenue" formatValue={formatCurrency} formatAxisValue={formatCurrencyAxis} color="#16836A" variant="line" tooltipLabel={(row) => formatDashboardTooltipDate(String(row.date))} />
            </DashboardPanel>
          </div>

          <div className="dashboard-grid-two">
            <DashboardPanel title="Sales by user" description="Bars compare counts by original recorded sale creator, not the editor. Sales count is not a measure of employee quality.">
              {data.userPerformance.length === 0 ? <DashboardEmpty message="No completed sales in this period." /> : (
                <div className="dashboard-performance-list">
                  {data.userPerformance.map((seller) => (
                    <button key={seller.userId ?? 'legacy'} type="button" className={`dashboard-performance-row ${selectedUserId === seller.userId ? 'is-selected' : ''}`} onClick={() => setSelectedUserId(seller.userId ?? '')} disabled={!seller.userId} title={seller.displayName}>
                      <span className="dashboard-person-avatar" aria-hidden="true">{metricInitials(seller.displayName) || '?'}</span><span className="dashboard-person-name">{seller.displayName}</span><strong>{formatNumber(seller.salesCount)} sales</strong><em>{formatCurrency(seller.revenue)}</em>
                      <span className="dashboard-share-track" aria-hidden="true"><span style={{ width: `${data.userPerformance[0]?.salesCount ? Math.max(0, Math.min(100, seller.salesCount / data.userPerformance[0].salesCount * 100)) : 0}%` }} /></span>
                    </button>
                  ))}
                </div>
              )}
              {data.userPerformanceHasMore && <button className="btn-secondary btn-sm m-3" type="button" onClick={() => setSellerOffset((offset) => offset + 100)}>Load more sellers</button>}
              {selectedUserId && data.selectedUserDailyActivity && (
                <div className="dashboard-user-detail"><DashboardBars title="Selected seller daily activity" data={data.selectedUserDailyActivity} label="date" value="salesCount" tooltipLabel={(row) => formatDashboardTooltipDate(String(row.date))} /></div>
              )}
            </DashboardPanel>

            <DashboardPanel title="Sales by company" description="Bars compare completed sales counts; revenue values are shown directly.">
              {data.companyPerformance.length === 0 ? <DashboardEmpty message="No company sales data." /> : (
                <div className="dashboard-company-list">{data.companyPerformance.map((company) => (
                  <div className="dashboard-company-row" key={company.companyId} title={company.companyName}>
                    <span className="dashboard-company-name">{company.companyName}</span><strong>{formatNumber(company.salesCount)} sales</strong><em>{formatCurrency(company.revenue)}</em>
                    <span className="dashboard-share-track" aria-hidden="true"><span style={{ width: `${data.companyPerformance[0]?.salesCount ? Math.max(0, Math.min(100, company.salesCount / data.companyPerformance[0].salesCount * 100)) : 0}%` }} /></span>
                  </div>
                ))}</div>
              )}
              {data.companyPerformanceHasMore && <button className="btn-secondary btn-sm m-3" type="button" onClick={() => setCompanyOffset((offset) => offset + 500)}>Load more companies</button>}
            </DashboardPanel>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  return user?.role === 'superadmin' ? <SuperadminDashboard /> : <OperationalDashboard />;
}
