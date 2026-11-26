import { hasPermission } from '../lib/permissions';

import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { reportBucketRange } from '../lib/report-overview';
import { formatReportAxisMoney, formatReportTrendPeriod, reportChartTicks } from '../lib/report-chart';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import {
  IconReceipt,
  IconTrendUp,
  IconBox,
  IconBuilding,
  IconWarning,
  IconDownload,
  IconCalendar,
  IconSearch,
} from '../components/icons';
import '../styles/ReportsPage.css';

type Tab = 'overview' | 'sales' | 'profit' | 'items';
type DatePreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';

type ItemSort = 'revenue' | 'quantity' | 'profit';
type OverviewGrouping = 'day' | 'week' | 'month';
type OverviewDetailType = 'revenue' | 'packing' | 'salary' | 'expense' | 'item' | 'cogs' | 'profit';

interface SalesByCompanyRow {
  companyId: string;
  companyName: string;
  companyCode: string;
  salesCount: number;
  itemsRevenue?: number;
  packingRevenue?: number;
  totalRevenue?: number;
}

interface SalesResponse {
  rows: SalesByCompanyRow[];
  totals: {
    salesCount: number;
    itemsRevenue?: number;
    packingRevenue?: number;
    totalRevenue?: number;
  };
}

interface ProfitResponse {
  salesCount: number;
  itemsRevenue: number;
  cogs: number;
  grossProfit: number;
  packingRevenue: number;
  salaryExpense: number;
  salaryEntryCount: number;
  otherExpenses: number;
  expenseEntryCount: number;
  operatingProfit: number;
}

interface ItemRow {
  itemId: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  quantity: number;
  revenue?: number;
  cost?: number;
  profit?: number;
}

interface ItemsResponse {
  rows: ItemRow[];
  totals: {
    quantity: number;
    revenue?: number;
    cost?: number;
    profit?: number;
  };
}

interface OverviewCompany {
  companyId: string;
  companyName: string;
  companyCode: string;
  salesCount: number;
  itemsRevenue?: number;
  packingRevenue?: number;
  totalRevenue?: number;
}

interface OverviewTrend {
  period: string;
  salesCount?: number;
  itemsRevenue?: number;
  packingRevenue?: number;
  totalRevenue?: number;
  financialItemsRevenue?: number;
  cogs?: number;
  salaryExpense?: number;
  otherExpenses?: number;
  operatingProfit?: number | null;
}

interface OverviewItem extends ItemRow {
  cost?: number;
  profit?: number;
}

interface OverviewResponse {
  grouping: OverviewGrouping;
  selectedCompanyId: string | null;
  canViewFinancials: boolean;
  companies: OverviewCompany[];
  totals: {
    salesCount: number;
    itemsRevenue: number;
    packingRevenue: number;
    totalRevenue: number;
    itemsSold: number;
  };
  revenueTrend: OverviewTrend[];
  profitTrend?: OverviewTrend[];
  topItems: OverviewItem[];
  financial?: {
    itemsRevenue: number;
    cogs: number;
    grossProfit: number;
    packingRevenue: number;
    salaryExpense: number;
    salaryEntryCount: number;
    otherExpenses: number;
    expenseEntryCount: number;
    operatingProfit: number | null;
    expensesUnallocated: boolean;
    operatingProfitUnavailableReason: string | null;
  };
}

interface OverviewDetailRow {
  id?: string;
  saleNumber?: string;
  completedAt?: string | null;
  subtotal?: number | string;
  packingCharge?: number | string;
  grandTotal?: number | string;
  company?: { id: string; name: string; code: string };
  salaryPeriod?: string;
  amount?: number | string | null;
  employee?: { employeeNumber: string; fullName: string };
  category?: string;
  description?: string | null;
  expenseDate?: string;
  quantity?: number;
  unitPrice?: number | string;
  lineTotal?: number | string;
  unitCost?: number | string;
  item?: { id: string; sku: string; nameEn: string; nameSi: string };
}

interface OverviewDetailResponse {
  type: OverviewDetailType;
  rows: OverviewDetailRow[];
  truncated: boolean;
  unallocated: boolean;
  canViewFinancials?: boolean;
  financial?: OverviewResponse['financial'];
}

function defaultFrom(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

function dateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function presetRange(preset: Exclude<DatePreset, 'custom'>): [string, string] {
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (preset === 'today') return [dateString(end), dateString(end)];
  if (preset === 'this_week') {
    const start = new Date(end);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return [dateString(start), dateString(end)];
  }
  if (preset === 'this_month') {
    return [dateString(new Date(end.getFullYear(), end.getMonth(), 1)), dateString(end)];
  }

  return [
    dateString(new Date(end.getFullYear(), end.getMonth() - 1, 1)),
    dateString(new Date(end.getFullYear(), end.getMonth(), 0)),
  ];
}

function formatRange(from: string, to: string): string {
  const format = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  return `${format(from)} - ${format(to)}`;
}

function defaultTo(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function money(value: number): string {
  return `Rs ${value.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function downloadFile(
  url: string,
  fallbackName: string
): Promise<void> {
  const response = await fetch(`/api${url}`, {
    credentials: 'include',
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Download failed');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] || fallbackName;

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Allow the browser to start the download before releasing the URL.
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export default function ReportsPage() {
  const { user } = useAuth();
  const canViewProfit = (user?.role === 'superadmin' || user?.role === 'admin') && hasPermission(user, 'finance:view');
  const [tab, setTab] = useState<Tab>('overview');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');

  const invalidRange = !from || !to || from > to;

  function applyPreset(preset: Exclude<DatePreset, 'custom'>) {
    const [presetFrom, presetTo] = presetRange(preset);
    setDatePreset(preset);
    setFrom(presetFrom);
    setTo(presetTo);
  }

  const presetOptions: { value: Exclude<DatePreset, 'custom'>; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'this_week', label: 'This week' },
    { value: 'this_month', label: 'This month' },
    { value: 'last_month', label: 'Last month' },
  ];

  return (
    <div className="reports-page space-y-5">
      <PageHeader
        title="Reports"
        subtitle="Understand revenue, profitability, and product performance."
      />

      <div className="reports-toolbar">
      {/* Report navigation */}
      <div className="reports-tabs" role="tablist" aria-label="Report category">
        <TabBtn
          label="Overview"
          icon={<IconTrendUp size={16} />}
          active={tab === 'overview'}
          onClick={() => setTab('overview')}
          id="overview"
        />
        <TabBtn
          label="Sales"
          icon={<IconReceipt size={16} />}
          active={tab === 'sales'}
          onClick={() => setTab('sales')}
          id="sales"
        />
        {canViewProfit && (
          <TabBtn
            label="Profit"
            icon={<IconTrendUp size={16} />}
            active={tab === 'profit'}
            onClick={() => setTab('profit')}
            id="profit"
          />
        )}
        <TabBtn
          label="Items"
          icon={<IconBox size={16} />}
          active={tab === 'items'}
          onClick={() => setTab('items')}
          id="items"
        />
      </div>

      {/* Date range */}
      <section className="reports-date-panel" aria-label="Report date range">
        <div className="reports-date-heading">
          <span className="reports-date-icon"><IconCalendar size={17} /></span>
          <span>
            <span className="reports-date-label">Reporting period</span>
            <strong>{formatRange(from, to)}</strong>
          </span>
        </div>
        <div className="reports-date-controls">
          <div className="reports-presets" aria-label="Quick date range">
            {presetOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={datePreset === option.value}
                className={`reports-preset ${datePreset === option.value ? 'is-active' : ''}`}
                onClick={() => applyPreset(option.value)}
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={datePreset === 'custom'}
              className={`reports-preset ${datePreset === 'custom' ? 'is-active' : ''}`}
              onClick={() => setDatePreset('custom')}
            >
              Custom
            </button>
          </div>
          <div className="reports-date-inputs">
            <label>
              <span>From</span>
              <input
                id="report-from"
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => {
                  setDatePreset('custom');
                  setFrom(event.target.value);
                }}
              />
            </label>
            <span className="reports-date-separator" aria-hidden="true">to</span>
            <label>
              <span>To</span>
              <input
                id="report-to"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => {
                  setDatePreset('custom');
                  setTo(event.target.value);
                }}
              />
            </label>
          </div>
        </div>
        {invalidRange && (
          <p className="reports-date-error" role="alert">
            Choose a valid date range. The end date must be on or after the start date.
          </p>
        )}
      </section>
      </div>

      {invalidRange ? (
        <ErrorBox message="Choose a valid date range to load this report." />
      ) : (
        <div
          id="reports-panel"
          className="reports-content"
          role="tabpanel"
          aria-labelledby={`report-tab-${tab}`}
        >
          {tab === 'overview' && <OverviewTab from={from} to={to} />}
          {tab === 'sales' && <SalesTab from={from} to={to} />}
          {tab === 'profit' && canViewProfit && <ProfitTab from={from} to={to} />}
          {tab === 'items' && <ItemsTab from={from} to={to} />}
        </div>
      )}
    </div>
  );
}

function OverviewTab({ from, to }: { from: string; to: string }) {
  const [companyId, setCompanyId] = useState('');
  const [grouping, setGrouping] = useState<OverviewGrouping>('day');
  const [itemSort, setItemSort] = useState<ItemSort>('quantity');
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [detail, setDetail] = useState<{
    type: OverviewDetailType;
    from: string;
    to: string;
    itemId?: string;
  } | null>(null);
  const [detailData, setDetailData] = useState<OverviewDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const params = new URLSearchParams({ from, to, grouping });
    if (companyId) params.set('companyId', companyId);

    setLoading(true);
    setError(null);
    api.get<OverviewResponse>(`/reports/overview?${params}`, { signal: controller.signal })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Failed to load overview report');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [from, to, grouping, companyId, retryKey]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    if (!detail) {
      setDetailData(null);
      setDetailLoading(false);
      setDetailError(null);
      return () => {
        cancelled = true;
      };
    }

    const params = new URLSearchParams({
      from: detail.from,
      to: detail.to,
      type: detail.type,
    });
    if (companyId) params.set('companyId', companyId);
    if (detail.itemId) params.set('itemId', detail.itemId);

    setDetailLoading(true);
    setDetailError(null);
    api.get<OverviewDetailResponse>(`/reports/overview/drilldown?${params}`, { signal: controller.signal })
      .then((result) => {
        if (!cancelled) setDetailData(result);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setDetailError(cause instanceof Error ? cause.message : 'Unable to load details');
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [detail, companyId]);

  function openDetail(
    type: OverviewDetailType,
    range: [string, string] = [from, to],
    itemId?: string,
  ) {
    setDetail({ type, from: range[0], to: range[1], itemId });
  }

  const filteredItems = useMemo(() => {
    if (!data) return [];
    return [...data.topItems].sort((a, b) => {
      if (itemSort === 'quantity') return b.quantity - a.quantity;
      if (itemSort === 'profit') return (b.profit ?? Number.NEGATIVE_INFINITY) - (a.profit ?? Number.NEGATIVE_INFINITY);
      return (b.revenue ?? 0) - (a.revenue ?? 0);
    }).slice(0, 5);
  }, [data, itemSort]);

  if (loading && !data) return <SkeletonTable cols={6} rows={5} />;
  if (error && !data) {
    return <ErrorBox message={error} onRetry={() => setRetryKey((key) => key + 1)} />;
  }
  if (!data) return null;

  const selectedCompany = data.companies.find((company) => company.companyId === companyId);
  const financial = data.financial;
  const itemsRevenue = financial?.itemsRevenue ?? data.totals.itemsRevenue ?? 0;
  const topItemMax = Math.max(
    0,
    ...filteredItems.map((item) =>
      Math.abs(itemSort === 'quantity' ? item.quantity : itemSort === 'profit' ? item.profit ?? 0 : item.revenue ?? 0),
    ),
  );
  const maxCompanyRevenue = Math.max(0, ...data.companies.map((company) => company.totalRevenue ?? 0));
  const maxFinancialValue = financial
    ? Math.max(
        1,
        itemsRevenue,
        financial.packingRevenue,
        financial.cogs,
        financial.salaryExpense,
        financial.otherExpenses,
        Math.abs(financial.operatingProfit ?? 0),
      )
    : 1;
  const modalTitle = detail?.type === 'profit'
    ? 'Operating profit breakdown'
    : detail?.type === 'salary'
      ? 'Paid salary entries'
      : detail?.type === 'expense'
        ? 'Other expense entries'
        : detail?.type === 'packing'
          ? 'Packing revenue details'
          : detail?.type === 'item'
            ? 'Item performance details'
              : detail?.type === 'cogs'
                ? 'Cost of goods sold details'
            : 'Completed sales details';

  return (
    <div className="reports-section overview-dashboard">
      <section className="overview-filter-bar" aria-label="Overview filters">
        <div className="overview-filter-context">
          <span className="overview-filter-icon"><IconBuilding size={17} /></span>
          <div>
            <strong>{selectedCompany ? selectedCompany.companyName : 'All companies'}</strong>
            <span>{formatRange(from, to)}</span>
          </div>
        </div>
        <div className="overview-filter-controls">
          <label>
            <span>Company</span>
            <select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
              <option value="">All companies</option>
              {data.companies.map((company) => (
                <option key={company.companyId} value={company.companyId}>
                  {company.companyName} · {company.companyCode}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Chart grouping</span>
            <select value={grouping} onChange={(event) => setGrouping(event.target.value as OverviewGrouping)}>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
          {loading && <span className="overview-refreshing" role="status">Updating…</span>}
        </div>
      </section>

      {error && (
        <div className="overview-inline-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setRetryKey((key) => key + 1)}>Retry</button>
        </div>
      )}

      {selectedCompany && (
        <div className="overview-selected-company">
          <div>
            <span>Company performance</span>
            <strong>{selectedCompany.companyName} <small>{selectedCompany.companyCode}</small></strong>
          </div>
          <button type="button" onClick={() => setCompanyId('')}>View all companies</button>
        </div>
      )}

      <div className={`reports-summary-grid overview-summary-grid ${financial ? 'has-financials' : ''}`}>
        <SummaryCard label="Completed sales" value={data.totals.salesCount.toLocaleString()} accent="slate" icon={<IconReceipt size={17} />} />
        <SummaryCard label="Items sold" value={data.totals.itemsSold.toLocaleString()} accent="indigo" icon={<IconBox size={17} />} />
        {data.canViewFinancials && <>
        <button type="button" className="overview-metric-button" onClick={() => openDetail('revenue')}>
          <SummaryCard label="Total revenue" value={money(data.totals.totalRevenue ?? 0)} accent="green" icon={<IconTrendUp size={17} />} />
        </button>
        {financial && (
          <button
            type="button"
            className={`overview-metric-button overview-profit-metric ${financial.operatingProfit == null ? 'is-unavailable' : ''}`}
            onClick={() => financial.operatingProfit != null && openDetail('profit')}
            disabled={financial.operatingProfit == null}
          >
            <SummaryCard label="Operating profit" value={financial.operatingProfit == null ? 'Unallocated' : money(financial.operatingProfit)} accent={financial.operatingProfit == null ? 'slate' : financial.operatingProfit >= 0 ? 'green' : 'red'} icon={<IconTrendUp size={17} />} />
          </button>
        )}
        <button type="button" className="overview-metric-button" onClick={() => openDetail('packing')}>
          <SummaryCard label="Packing revenue" value={money(data.totals.packingRevenue ?? 0)} accent="amber" />
        </button>
        </>}
        {financial && (
          <SummaryCard
            label={selectedCompany ? 'Unallocated expenses' : 'Total expenses'}
            value={money(financial.salaryExpense + financial.otherExpenses)}
            accent="red"
          />
        )}
      </div>

      {financial?.expensesUnallocated && (
        <p className="overview-unallocated-note">
          {financial.operatingProfitUnavailableReason} {financial.operatingProfit == null && 'Company-level operating profit is not shown.'}
        </p>
      )}

      <section className="card reports-chart-card overview-company-card" aria-labelledby="overview-companies-title">
        <div className="reports-card-heading">
          <div>
            <h2 id="overview-companies-title">Company comparison</h2>
            <p>Select a company to filter the dashboard to its sales and item performance.</p>
          </div>
          <span className="overview-company-count">{data.companies.length} companies</span>
        </div>
        {data.companies.length === 0 ? (
          <p className="reports-chart-empty">No companies are available for this account.</p>
        ) : (
          <div className="overview-company-list">
            {data.companies.map((company) => {
              const isSelected = company.companyId === companyId;
              const width = maxCompanyRevenue > 0
                ? ((company.totalRevenue ?? 0) / maxCompanyRevenue) * 100
                : 0;
              return (
                <button
                  type="button"
                  key={company.companyId}
                  className={`overview-company-row ${isSelected ? 'is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => setCompanyId(isSelected ? '' : company.companyId)}
                >
                  <span className="overview-company-identity">
                    <strong>{company.companyName}</strong>
                    <small>{company.companyCode}</small>
                  </span>
                  <span className="overview-company-main">
                    <span className="overview-company-bar"><span style={{ width: `${width}%` }} /></span>
                    <span className="overview-company-stats">
                      <span>{company.salesCount.toLocaleString()} sales</span>
                      {data.canViewFinancials && <><span>Items {money(company.itemsRevenue ?? 0)}</span>
                      <span>Packing {money(company.packingRevenue ?? 0)}</span></>}
                    </span>
                  </span>
                  {data.canViewFinancials && <strong className="overview-company-total">{money(company.totalRevenue ?? 0)}</strong>}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="overview-chart-grid">
        {data.canViewFinancials && <section className="card reports-chart-card" aria-labelledby="overview-revenue-trend-title">
          <div className="reports-card-heading">
            <div>
              <h2 id="overview-revenue-trend-title">Revenue trend</h2>
              <p>Click a point to inspect sales in that period.</p>
            </div>
          </div>
          <OverviewTrendChart
            trends={data.revenueTrend}
            metric="totalRevenue"
            grouping={grouping}
            from={from}
            to={to}
            formatValue={money}
            onSelect={(range) => openDetail('revenue', range)}
          />
        </section>}

        {financial && (
          <section className="card reports-chart-card overview-financial-chart" aria-labelledby="overview-financial-chart-title">
            <div className="reports-card-heading">
              <div>
                <h2 id="overview-financial-chart-title">Revenue vs expenses</h2>
                <p>Click a category to inspect its underlying records.</p>
              </div>
            </div>
            <div className="overview-breakdown-chart">
              <OverviewBreakdownButton label="Items revenue" value={itemsRevenue} maxValue={maxFinancialValue} tone="income" onClick={() => openDetail('revenue')} />
              <OverviewBreakdownButton label="Packing revenue" value={financial.packingRevenue} maxValue={maxFinancialValue} tone="income-secondary" onClick={() => openDetail('packing')} />
              <OverviewBreakdownButton label="Cost of goods sold" value={financial.cogs} maxValue={maxFinancialValue} tone="cost" onClick={() => openDetail('cogs')} />
              <OverviewBreakdownButton label="Gross profit" value={financial.grossProfit} maxValue={maxFinancialValue} tone="income" onClick={() => openDetail('profit')} />
              {financial.operatingProfit != null && (
                <OverviewBreakdownButton label="Operating profit" value={financial.operatingProfit} maxValue={maxFinancialValue} tone={financial.operatingProfit >= 0 ? 'income' : 'expense'} onClick={() => openDetail('profit')} />
              )}
              <OverviewBreakdownButton label={`Salary expenses${selectedCompany ? ' · unallocated' : ''}`} value={financial.salaryExpense} maxValue={maxFinancialValue} tone="expense" onClick={() => openDetail('salary')} />
              <OverviewBreakdownButton label={`Other expenses${selectedCompany ? ' · unallocated' : ''}`} value={financial.otherExpenses} maxValue={maxFinancialValue} tone="expense-secondary" onClick={() => openDetail('expense')} />
            </div>
          </section>
        )}

        {financial && (
          <section className="card reports-chart-card" aria-labelledby="overview-profit-trend-title">
            <div className="reports-card-heading">
              <div>
                <h2 id="overview-profit-trend-title">Operating profit trend</h2>
                <p>{selectedCompany ? 'Profit trend is unavailable because overhead cannot be assigned to one company.' : 'Click a point to inspect its financial breakdown.'}</p>
              </div>
            </div>
            {selectedCompany ? (
              <p className="overview-chart-unavailable">Company-level salary and other expenses are not recorded, so this trend is not calculated.</p>
            ) : (
              <OverviewTrendChart
                trends={data.profitTrend ?? []}
                metric="operatingProfit"
                grouping={grouping}
                from={from}
                to={to}
                formatValue={money}
                onSelect={(range) => openDetail('profit', range)}
                positiveTone
              />
            )}
          </section>
        )}

        {financial && (
          <section className="card reports-chart-card" aria-labelledby="overview-expenses-title">
            <div className="reports-card-heading">
              <div>
                <h2 id="overview-expenses-title">Expense breakdown</h2>
                <p>Organization-wide expenses not attributable to a company.</p>
              </div>
            </div>
            <div className="overview-breakdown-chart">
              <OverviewBreakdownButton label={`Paid salaries · ${financial.salaryEntryCount} entries`} value={financial.salaryExpense} maxValue={Math.max(1, financial.salaryExpense, financial.otherExpenses)} tone="expense" onClick={() => openDetail('salary')} />
              <OverviewBreakdownButton label={`Other expenses · ${financial.expenseEntryCount} entries`} value={financial.otherExpenses} maxValue={Math.max(1, financial.salaryExpense, financial.otherExpenses)} tone="expense-secondary" onClick={() => openDetail('expense')} />
            </div>
          </section>
        )}

        <section className="card reports-chart-card overview-top-items" aria-labelledby="overview-top-items-title">
          <div className="reports-card-heading reports-items-chart-heading">
            <div>
              <h2 id="overview-top-items-title">Top five items</h2>
              <p>Click an item to inspect its sold lines.</p>
            </div>
            <label className="reports-chart-select">
              <span className="sr-only">Rank items by</span>
              <select value={itemSort} onChange={(event) => setItemSort(event.target.value as ItemSort)}>
                {data.canViewFinancials && <option value="revenue">Revenue</option>}
                <option value="quantity">Quantity sold</option>
                {financial && <option value="profit">Profit</option>}
              </select>
            </label>
          </div>
          {filteredItems.length === 0 ? (
            <p className="reports-chart-empty">No items were sold in this period.</p>
          ) : (
            <div className="overview-top-item-list">
              {filteredItems.map((item, index) => {
                const metric = itemSort === 'quantity' ? item.quantity : itemSort === 'profit' ? item.profit ?? 0 : item.revenue ?? 0;
                const width = topItemMax > 0 ? Math.max(Math.abs(metric) / topItemMax * 100, metric ? 2 : 0) : 0;
                const value = itemSort === 'quantity' ? `${item.quantity.toLocaleString()} units` : money(metric);
                return (
                  <button
                    type="button"
                    className={`overview-top-item ${itemSort === 'profit' && metric < 0 ? 'is-negative' : ''}`}
                    key={item.itemId}
                    onClick={() => openDetail('item', [from, to], item.itemId)}
                  >
                    <span className="overview-item-rank">{String(index + 1).padStart(2, '0')}</span>
                    <span className="overview-item-name">
                      <strong className="sinhala">{item.nameSi || item.nameEn}</strong>
                      <small>
                        {item.nameEn} · {item.sku}
                        {itemSort === 'revenue' && itemsRevenue > 0
                          ? ` · ${((item.revenue ?? 0) / itemsRevenue * 100).toFixed(1)}% of item revenue`
                          : ''}
                      </small>
                      <span className="overview-item-track"><span style={{ width: `${width}%` }} /></span>
                    </span>
                    <strong className="overview-item-value">{value}</strong>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={modalTitle}
        description={`Report detail · ${detail ? formatRange(detail.from, detail.to) : ''}`}
        size="xl"
        footer={<button type="button" className="btn-secondary" onClick={() => setDetail(null)}>Back to overview</button>}
      >
        {detailLoading ? (
          <div className="py-8 text-center text-sm text-slate-500" role="status">Loading report details…</div>
        ) : detailError ? (
          <div className="overview-detail-error" role="alert">
            <p>{detailError}</p>
            <button
              type="button"
              className="reports-retry-button"
              onClick={() => setDetail((current) => current ? { ...current } : current)}
            >
              Retry
            </button>
          </div>
        ) : detailData ? (
          detailData.type === 'profit' && detailData.financial
            ? <ProfitBreakdownDetails financial={detailData.financial} />
            : <OverviewDetailContent detail={detailData} />
        ) : null}
      </Modal>
    </div>
  );
}

function OverviewBreakdownButton({
  label,
  value,
  maxValue,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  maxValue: number;
  tone: 'income' | 'income-secondary' | 'cost' | 'expense' | 'expense-secondary';
  onClick?: () => void;
}) {
  const Component = onClick ? 'button' : 'div';
  return (
    <Component
      type={onClick ? 'button' : undefined}
      className={`overview-breakdown-row tone-${tone} ${onClick ? 'is-clickable' : ''}`}
      onClick={onClick}
    >
      <span className="overview-breakdown-main">
        <span className="overview-breakdown-label">{label}</span>
        <span className="overview-breakdown-track" aria-hidden="true">
          <span style={{ width: `${Math.min(Math.max(Math.abs(value) / maxValue, 0), 100)}%` }} />
        </span>
      </span>
      <strong>{money(value)}</strong>
    </Component>
  );
}

function OverviewTrendChart({
  trends,
  metric,
  grouping,
  from,
  to,
  formatValue,
  onSelect,
  positiveTone = false,
}: {
  trends: OverviewTrend[];
  metric: 'totalRevenue' | 'operatingProfit';
  grouping: OverviewGrouping;
  from: string;
  to: string;
  formatValue: (value: number) => string;
  onSelect: (range: [string, string]) => void;
  positiveTone?: boolean;
}) {
  const chartId = useId();
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null);
  const points = trends
    .map((trend) => ({ period: trend.period, value: trend[metric] }))
    .filter((point): point is { period: string; value: number } => typeof point.value === 'number');
  if (points.length === 0) {
    return <p className="overview-chart-unavailable">No report data is available for this period.</p>;
  }

  const width = 800;
  const height = 264;
  const top = 20;
  const bottom = 34;
  const left = 112;
  const right = 24;
  const values = points.map((point) => point.value);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const isFlat = max === min;
  const coords = points.map((point, index) => ({
    ...point,
    x: points.length === 1 ? width / 2 : left + index * (width - left - right) / (points.length - 1),
    y: isFlat
      ? top + (height - top - bottom) / 2
      : top + ((max - point.value) / span) * (height - top - bottom),
  }));
  const line = coords.map((point) => `${point.x},${point.y}`).join(' ');
  const ticks = reportChartTicks(min, max, top, height, bottom);
  const chartLabel = `${metric === 'totalRevenue' ? 'Revenue' : 'Operating profit'} over time`;
  const chartDescription = points.length === 1
    ? `One ${grouping} period, ${points[0].period}, with a value of ${formatValue(points[0].value)}. Select the point to view details.`
    : `${points.length} ${grouping} periods from ${points[0].period} through ${points[points.length - 1].period}. Select a point to view its report details.`;

  return (
    <div className={`overview-trend-chart ${positiveTone ? 'is-profit-trend' : ''}`}>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={`${chartId}-title ${chartId}-description`}>
        <title id={`${chartId}-title`}>{chartLabel}</title>
        <desc id={`${chartId}-description`}>{chartDescription}</desc>
        {ticks.map((tick) => (
          <g className="overview-chart-tick" key={tick.fraction} aria-hidden="true">
            <line
              x1={left}
              y1={tick.y}
              x2={width - right}
              y2={tick.y}
              className={tick.value === 0 ? 'overview-chart-axis' : 'overview-chart-gridline'}
            />
            <text x={left - 12} y={tick.y} textAnchor="end" dominantBaseline="middle">
              {formatReportAxisMoney(tick.value)}
            </text>
          </g>
        ))}
        {min < 0 && max > 0 && (
          <line y1={top + (max / span) * (height - top - bottom)} y2={top + (max / span) * (height - top - bottom)} x1={left} x2={width - right} className="overview-chart-zero" />
        )}
        {coords.length > 1 && <polyline points={line} className="overview-trend-line" />}
        {coords.map((point) => {
          const dateRange = reportBucketRange(point.period, grouping, from, to);
          const selected = selectedPeriod === point.period;
          return (
            <g
              key={point.period}
              className={`overview-trend-point ${selected ? 'is-selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`${point.period}: ${formatValue(point.value)}. View details.`}
              aria-pressed={selected}
              onClick={() => {
                setSelectedPeriod(point.period);
                onSelect(dateRange);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedPeriod(point.period);
                  onSelect(dateRange);
                }
              }}
            >
              <circle cx={point.x} cy={point.y} r="12" className="overview-trend-hit" />
              <circle cx={point.x} cy={point.y} r="4.5" className="overview-trend-dot" />
              <title>{`${point.period}: ${formatValue(point.value)}`}</title>
            </g>
          );
        })}
      </svg>
      <div className="overview-trend-labels" aria-hidden="true">
        <span>{formatReportTrendPeriod(points[0].period, grouping)}</span>
        {points.length > 2 && <span>{formatReportTrendPeriod(points[Math.floor(points.length / 2)].period, grouping)}</span>}
        {points.length > 1 && <span>{formatReportTrendPeriod(points[points.length - 1].period, grouping)}</span>}
      </div>
    </div>
  );
}

function ProfitBreakdownDetails({ financial }: {
  financial: NonNullable<OverviewResponse['financial']>;
}) {
  const rows = [
    { label: 'Items revenue', value: financial.itemsRevenue, tone: 'income' },
    { label: 'Cost of goods sold', value: -financial.cogs, tone: 'expense' },
    { label: 'Gross profit', value: financial.grossProfit, tone: 'subtotal' },
    { label: 'Packing revenue', value: financial.packingRevenue, tone: 'income' },
    { label: 'Salary expenses (unallocated)', value: -financial.salaryExpense, tone: 'expense' },
    { label: 'Other expenses (unallocated)', value: -financial.otherExpenses, tone: 'expense' },
  ];
  return (
    <div className="overview-profit-detail">
      {rows.map((row) => (
        <div className={`overview-profit-detail-row tone-${row.tone}`} key={row.label}>
          <span>{row.label}</span>
          <strong>{row.value < 0 ? `− ${money(Math.abs(row.value))}` : money(row.value)}</strong>
        </div>
      ))}
      <div className={`overview-profit-detail-total ${financial.operatingProfit != null && financial.operatingProfit < 0 ? 'is-negative' : ''}`}>
        <span>Operating profit</span>
        <strong>{financial.operatingProfit == null ? 'Unavailable for selected company' : money(financial.operatingProfit)}</strong>
      </div>
    </div>
  );
}

function OverviewDetailContent({ detail }: { detail: OverviewDetailResponse }) {
  if (detail.rows.length === 0) {
    return <p className="overview-chart-unavailable">No records were found for this selection.</p>;
  }
  const isSales = detail.type === 'revenue' || detail.type === 'packing';
  const isItem = detail.type === 'item' || detail.type === 'cogs';
  const itemQuantityByDate = detail.type === 'item'
    ? detail.rows.reduce<Record<string, number>>((summary, row) => {
        if (!row.completedAt) return summary;
        const date = row.completedAt.slice(0, 10);
        summary[date] = (summary[date] ?? 0) + (row.quantity ?? 0);
        return summary;
      }, {})
    : {};
  const quantityRows = Object.entries(itemQuantityByDate).sort(([a], [b]) => a.localeCompare(b));
  const maxDailyQuantity = Math.max(0, ...quantityRows.map(([, quantity]) => quantity));
  return (
    <div className="overview-detail-content">
      {detail.unallocated && (
        <p className="overview-unallocated-note">These entries are not linked to a company in the available records.</p>
      )}
      {detail.truncated && (
        <p className="overview-detail-limit">Showing the most recent 250 records.</p>
      )}
      {quantityRows.length > 0 && !detail.truncated && (
        <section className="overview-item-quantity-trend" aria-label="Item quantity sold by day">
          <strong>Quantity sold by day</strong>
          <div>
            {quantityRows.map(([date, quantity]) => (
              <span key={date}>
                <small>{date}</small>
                <span className="overview-item-quantity-track">
                  <span style={{ width: `${maxDailyQuantity ? quantity / maxDailyQuantity * 100 : 0}%` }} />
                </span>
                <b>{quantity.toLocaleString()}</b>
              </span>
            ))}
          </div>
        </section>
      )}
      <div className="overflow-x-auto">
        <table className="table-base reports-table min-w-[700px]">
          <thead>
            <tr>
              {isSales ? (
                <>
                  <th>Sale</th><th>Date</th><th>Company</th><th className="table-num">Items</th><th className="table-num">Packing</th><th className="table-num">Total</th>
                </>
              ) : detail.type === 'salary' ? (
                <>
                  <th>Employee</th><th>Employee number</th><th>Salary period</th><th className="table-num">Amount</th>
                </>
              ) : detail.type === 'expense' ? (
                <>
                  <th>Date</th><th>Category</th><th>Description</th><th className="table-num">Amount</th>
                </>
              ) : (
                <>
                  <th>Item</th><th>Sale</th><th>Date</th><th>Company</th><th className="table-num">Qty</th>
                  {detail.canViewFinancials && <th className="table-num">Revenue</th>}
                  {detail.rows.some((row) => row.unitCost != null) && <th className="table-num">Cost</th>}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {detail.rows.map((row, index) => (
              <tr key={row.id ?? `${row.saleNumber ?? ''}-${row.item?.id ?? ''}-${row.employee?.employeeNumber ?? ''}-${row.expenseDate ?? ''}-${index}`}>
                {isSales ? (
                  <>
                    <td className="font-medium">{row.saleNumber}</td>
                    <td>{row.completedAt ? new Date(row.completedAt).toLocaleString() : '—'}</td>
                    <td>{row.company?.name ?? '—'}</td>
                    <td className="table-num">{money(Number(row.subtotal ?? 0))}</td>
                    <td className="table-num">{money(Number(row.packingCharge ?? 0))}</td>
                    <td className="table-num font-semibold">{money(Number(row.grandTotal ?? 0))}</td>
                  </>
                ) : detail.type === 'salary' ? (
                  <>
                    <td>{row.employee?.fullName}</td>
                    <td>{row.employee?.employeeNumber}</td>
                    <td>{row.salaryPeriod ? new Date(row.salaryPeriod).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : '—'}</td>
                    <td className="table-num font-semibold">{money(Number(row.amount ?? 0))}</td>
                  </>
                ) : detail.type === 'expense' ? (
                  <>
                    <td>{row.expenseDate ? new Date(row.expenseDate).toLocaleDateString() : '—'}</td>
                    <td>{row.category}</td>
                    <td>{row.description || '—'}</td>
                    <td className="table-num font-semibold">{money(Number(row.amount ?? 0))}</td>
                  </>
                ) : (
                  <>
                    <td><span className="sinhala">{row.item?.nameSi}</span><small className="block text-slate-500">{row.item?.nameEn} · {row.item?.sku}</small></td>
                    <td>{row.saleNumber}</td>
                    <td>{row.completedAt ? new Date(row.completedAt).toLocaleString() : '—'}</td>
                    <td>{row.company?.name}</td>
                    <td className="table-num">{row.quantity?.toLocaleString()}</td>
                    {detail.canViewFinancials && <td className="table-num">{money(Number(row.lineTotal ?? 0))}</td>}
                    {detail.rows.some((entry) => entry.unitCost != null) && <td className="table-num">{row.unitCost == null ? '—' : money(Number(row.unitCost) * (row.quantity ?? 0))}</td>}
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isItem && <p className="overview-detail-limit">Item details use recorded sale-line quantities, prices, and costs.</p>}
    </div>
  );
}

// ============================================================
// Sales by company
// ============================================================
function SalesTab({ from, to }: { from: string; to: string }) {
  const toast = useToast();
  const { user } = useAuth();
  const canViewFinancials = (user?.role === 'superadmin' || user?.role === 'admin') && hasPermission(user, 'finance:view');
  const [data, setData] = useState<SalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);

  async function handleExport(format: 'pdf' | 'excel') {
    setExporting(format);

    try {
      await downloadFile(
        `/reports/export/sales-by-company/${format}?from=${from}&to=${to}`,
        `sales-by-company-${from}-${to}.${format === 'pdf' ? 'pdf' : 'xlsx'}`
      );
      toast.success(`${format === 'pdf' ? 'PDF' : 'Excel'} report downloaded`);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Export failed'
      );
    } finally {
      setExporting(null);
    }
  }

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setErr(null);

    api
      .get<SalesResponse>(
        `/reports/sales-by-company?from=${from}&to=${to}`
      )
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((error) => {
        if (!cancelled) setErr(error.message || 'Failed to load sales report');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [from, to, retryKey]);

  if (loading) return <SkeletonTable cols={5} rows={5} />;
  if (err) return <ErrorBox message={err} onRetry={() => setRetryKey((key) => key + 1)} />;
  if (!data) return null;

  if (!canViewFinancials) {
    return (
      <div className="reports-section space-y-4">
        <div className="reports-summary-grid"><SummaryCard label="Completed sales" value={data.totals.salesCount.toLocaleString()} accent="slate" icon={<IconReceipt size={17} />} /></div>
        <div className="card reports-table-card overflow-hidden">
          <div className="reports-table-titlebar"><div><h3>Sales by company</h3><span>{data.rows.length} companies</span></div></div>
          <div className="overflow-x-auto"><table className="table-base reports-table"><thead><tr><th>Company</th><th className="table-num">Sales</th></tr></thead>
            <tbody>{data.rows.map((row) => <tr key={row.companyId}><td>{row.companyName}</td><td className="table-num">{row.salesCount.toLocaleString()}</td></tr>)}</tbody>
            <tfoot><tr className="reports-total-row"><td>Total</td><td className="table-num">{data.totals.salesCount.toLocaleString()}</td></tr></tfoot>
          </table></div>
        </div>
      </div>
    );
  }

  const revenueRows = [...data.rows].sort((a, b) => (b.totalRevenue ?? 0) - (a.totalRevenue ?? 0));
  const maxRevenue = Math.max(0, ...revenueRows.map((row) => row.totalRevenue ?? 0));

  return (
    <div className="reports-section space-y-4">
      <div className="reports-summary-grid reports-summary-four">
        <SummaryCard
          label="Completed sales"
          value={data.totals.salesCount.toLocaleString()}
          accent="slate"
          icon={<IconReceipt size={17} />}
        />
        <SummaryCard
          label="Items revenue"
          value={money(data.totals.itemsRevenue ?? 0)}
          accent="blue"
        />
        <SummaryCard
          label="Packing revenue"
          value={money(data.totals.packingRevenue ?? 0)}
          accent="amber"
        />
        <SummaryCard
          label="Total revenue"
          value={money(data.totals.totalRevenue ?? 0)}
          accent="green"
          icon={<IconTrendUp size={17} />}
        />
      </div>

      {data.rows.length === 0 ? (
        <div className="card reports-empty-card">
          <EmptyState
            icon={<IconReceipt size={30} />}
            title="No sales in this period"
            description="Try a different report period to see company revenue."
          />
        </div>
      ) : (
      <>
      <section className="card reports-chart-card" aria-labelledby="sales-revenue-chart-title">
        <div className="reports-card-heading">
          <div>
            <h2 id="sales-revenue-chart-title">Revenue by company</h2>
            <p>Companies ranked by total revenue in this period.</p>
          </div>
          <span className="reports-chart-total">{money(data.totals.totalRevenue ?? 0)}</span>
        </div>
        <div className="company-revenue-chart" role="list" aria-label="Revenue by company, highest first">
          {revenueRows.map((row, index) => {
            const rowRevenue = row.totalRevenue ?? 0;
            const width = maxRevenue > 0
              ? Math.max((rowRevenue / maxRevenue) * 100, rowRevenue > 0 ? 2 : 0)
              : 0;
            return (
              <div className="company-revenue-row" role="listitem" key={row.companyId}>
                <div className="company-revenue-label">
                  <span className="company-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="company-revenue-name">
                    <strong>{row.companyName}</strong>
                    <small>{row.companyCode}</small>
                  </span>
                </div>
                <div className="company-revenue-track" aria-hidden="true">
                  <span style={{ width: `${width}%` }} />
                </div>
                <strong className="company-revenue-value">{money(row.totalRevenue ?? 0)}</strong>
              </div>
            );
          })}
        </div>
      </section>

      <div className="card reports-table-card overflow-hidden">
        <div className="reports-table-titlebar">
          <div>
            <h3>Sales by company</h3>
            <span>{`${data.rows.length} compan${data.rows.length === 1 ? 'y' : 'ies'}`}</span>
          </div>
          <div className="reports-export-actions">
            <button
              type="button"
              className="reports-export-button"
              onClick={() => void handleExport('pdf')}
              disabled={exporting !== null}
            >
              <IconDownload size={13} />
              {exporting === 'pdf' ? 'Preparing PDF…' : 'PDF'}
            </button>
            <button
              type="button"
              className="reports-export-button"
              onClick={() => void handleExport('excel')}
              disabled={exporting !== null}
            >
              <IconDownload size={13} />
              {exporting === 'excel' ? 'Preparing Excel…' : 'Excel'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table-base reports-table min-w-[820px]">
            <thead>
              <tr>
                <th>Company</th>
                <th className="table-num">Sales</th>
                <th className="table-num">Items</th>
                <th className="table-num">Packing</th>
                <th className="table-num">Total revenue</th>
              </tr>
            </thead>

            <tbody>
              {data.rows.map((row) => (
                <tr key={row.companyId}>
                  <td>
                    <div className="text-sm font-medium text-slate-900">
                      {row.companyName}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {row.companyCode}
                    </div>
                  </td>
                  <td className="table-num tabular-nums">
                    {row.salesCount.toLocaleString()}
                  </td>
                  <td className="table-num tabular-nums">
                    {money(row.itemsRevenue ?? 0)}
                  </td>
                  <td className="table-num tabular-nums text-slate-500">
                    {money(row.packingRevenue ?? 0)}
                  </td>
                  <td className="table-num tabular-nums font-semibold text-slate-900">
                    {money(row.totalRevenue ?? 0)}
                  </td>
                </tr>
              ))}
            </tbody>

            <tfoot>
              <tr className="reports-total-row">
                <td className="px-4 py-3 text-sm text-slate-900">Total</td>
                <td className="table-num tabular-nums">
                  {data.totals.salesCount.toLocaleString()}
                </td>
                <td className="table-num tabular-nums">
                  {money(data.totals.itemsRevenue ?? 0)}
                </td>
                <td className="table-num tabular-nums">
                  {money(data.totals.packingRevenue ?? 0)}
                </td>
                <td className="table-num tabular-nums text-slate-900">
                  {money(data.totals.totalRevenue ?? 0)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      </>
      )}
    </div>
  );
}

// ============================================================
// Profit summary
// ============================================================
function ProfitTab({ from, to }: { from: string; to: string }) {
  const [data, setData] = useState<ProfitResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setErr(null);

    api
      .get<ProfitResponse>(`/reports/profit?from=${from}&to=${to}`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((error) => {
        if (!cancelled) setErr(error.message || 'Failed to load profit report');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [from, to, retryKey]);

  if (loading) return <SkeletonTable cols={4} rows={6} />;
  if (err) return <ErrorBox message={err} onRetry={() => setRetryKey((key) => key + 1)} />;
  if (!data) return null;

  const flowRows = [
    {
      label: `Items revenue (${data.salesCount} sales)`,
      value: data.itemsRevenue,
      kind: 'income' as const,
    },
    {
      label: 'Cost of goods sold',
      value: -data.cogs,
      kind: 'expense' as const,
    },
    {
      label: 'Gross profit',
      value: data.grossProfit,
      kind: 'subtotal' as const,
    },
    {
      label: 'Packing revenue',
      value: data.packingRevenue,
      kind: 'income' as const,
    },
    {
      label: `Salary expense (${data.salaryEntryCount} paid)`,
      value: -data.salaryExpense,
      kind: 'expense' as const,
    },
    {
      label: `Other expenses (${data.expenseEntryCount} entries)`,
      value: -data.otherExpenses,
      kind: 'expense' as const,
    },
    {
      label: 'Operating profit',
      value: data.operatingProfit,
      kind: 'total' as const,
    },
  ];
  const maxFlowValue = Math.max(0, ...flowRows.map((row) => Math.abs(row.value)));

  return (
    <div className="reports-section space-y-4">
      <section
        className={`profit-hero ${data.operatingProfit < 0 ? 'is-negative' : ''}`}
        aria-label="Operating profit"
      >
        <div className="profit-hero-copy">
          <span className="profit-hero-icon"><IconTrendUp size={19} /></span>
          <div>
            <p>Operating profit</p>
            <h2>{money(data.operatingProfit)}</h2>
          </div>
        </div>
        <span className="profit-hero-period">
          {data.salesCount.toLocaleString()} completed sales · {formatRange(from, to)}
        </span>
      </section>

      <div className="reports-summary-grid reports-profit-breakdown-grid">
        <SummaryCard
          label="Items revenue"
          value={money(data.itemsRevenue)}
          accent="blue"
        />
        <SummaryCard
          label="Cost of goods sold"
          value={money(data.cogs)}
          accent="amber"
        />
        <SummaryCard
          label="Gross profit"
          value={money(data.grossProfit)}
          accent={data.grossProfit >= 0 ? 'green' : 'red'}
        />
        <SummaryCard
          label="Packing revenue"
          value={money(data.packingRevenue)}
          accent="blue"
        />
        <SummaryCard
          label="Salary expenses"
          value={money(data.salaryExpense)}
          accent="amber"
        />
        <SummaryCard
          label="Other expenses"
          value={money(data.otherExpenses)}
          accent="red"
        />
      </div>

      <section className="card profit-flow-card" aria-labelledby="profit-flow-title">
        <div className="reports-card-heading">
          <div>
            <h2 id="profit-flow-title">Financial breakdown</h2>
            <p>How sales revenue moves through costs and operating expenses.</p>
          </div>
          <span className="profit-flow-period">{data.salesCount.toLocaleString()} completed sales</span>
        </div>

        <div className="profit-flow-list">
          {flowRows.map((row, index) => {
            const isTotal = row.kind === 'subtotal' || row.kind === 'total';
            const width = maxFlowValue > 0
              ? Math.max((Math.abs(row.value) / maxFlowValue) * 100, row.value !== 0 ? 2 : 0)
              : 0;
            return (
              <div
                key={row.label}
                className={`profit-flow-row profit-flow-${row.kind} ${isTotal ? 'is-total' : ''} ${row.value < 0 ? 'is-negative' : ''}`}
                style={{ animationDelay: `${index * 35}ms` }}
              >
                <span className="profit-flow-step">{String(index + 1).padStart(2, '0')}</span>
                <span className="profit-flow-label">{row.label}</span>
                <span className="profit-flow-track" aria-hidden="true">
                  <span style={{ width: `${width}%` }} />
                </span>
                <strong className="profit-flow-value">
                  {row.kind === 'expense' ? `− ${money(Math.abs(row.value))}` : money(row.value)}
                </strong>
              </div>
            );
          })}
        </div>

      </section>

      <div className="reports-calculation-note">
        <IconWarning size={15} />
        <p>
          <strong>Calculation notes</strong> Profit uses completed sales only; voided sales are excluded. Product costs use the cost snapshot recorded on each sale line. Salary expenses include entries marked paid within the selected period.
        </p>
      </div>
    </div>
  );
}

// ============================================================
// Item performance
// ============================================================
function ItemsTab({ from, to }: { from: string; to: string }) {
  const toast = useToast();
  const { user } = useAuth();

  const [data, setData] = useState<ItemsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [sort, setSort] = useState<ItemSort>('quantity');
  const [itemQuery, setItemQuery] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  const canViewFinancials =
    (user?.role === 'superadmin' || user?.role === 'admin') && hasPermission(user, 'finance:view');

  const canExport = canViewFinancials;

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setErr(null);

    api
      .get<ItemsResponse>(`/reports/items?from=${from}&to=${to}`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((error) => {
        if (!cancelled) setErr(error.message || 'Failed to load item report');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [from, to, retryKey]);

  const sorted = useMemo(() => {
    if (!data) return [];

    const query = itemQuery.trim().toLocaleLowerCase();

    return [...data.rows].filter((row) =>
      !query || [row.sku, row.nameEn, row.nameSi].some((value) =>
        value.toLocaleLowerCase().includes(query),
      ),
    ).sort((a, b) => {
      if (sort === 'quantity') return b.quantity - a.quantity;
      if (sort === 'profit') {
        if (a.profit == null) return b.profit == null ? 0 : 1;
        if (b.profit == null) return -1;
        return b.profit - a.profit;
      }
      return (b.revenue ?? 0) - (a.revenue ?? 0);
    });
  }, [data, sort, itemQuery]);

  const topItems = sorted.slice(0, 5);
  const topMetric = (row: ItemRow) =>
    sort === 'quantity' ? row.quantity : sort === 'profit' ? row.profit ?? null : row.revenue ?? null;
  const topMax = Math.max(0, ...topItems.map((row) => Math.abs(topMetric(row) ?? 0)));

  async function handleExport() {
    setExporting(true);

    try {
      await downloadFile(
        `/reports/export/items?from=${from}&to=${to}`,
        `items-${from}-${to}.xlsx`
      );
      toast.success('Excel report downloaded');
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Export failed'
      );
    } finally {
      setExporting(false);
    }
  }

  if (loading) return <SkeletonTable cols={7} rows={6} />;
  if (err) return <ErrorBox message={err} onRetry={() => setRetryKey((key) => key + 1)} />;
  if (!data) return null;

  return (
    <div className="reports-section space-y-4">
      <div className={`reports-summary-grid ${canViewFinancials ? 'reports-summary-four' : ''}`}>
        <SummaryCard
          label="Items sold"
          value={data.totals.quantity.toLocaleString()}
          accent="slate"
          icon={<IconBox size={17} />}
        />
        {canViewFinancials && <SummaryCard
          label="Total revenue"
          value={money(data.totals.revenue ?? 0)}
          accent="blue"
        />}
        {canViewFinancials && (
          <>
            <SummaryCard
              label="Total cost"
              value={data.totals.cost == null ? '—' : money(data.totals.cost)}
              accent="amber"
            />
            <SummaryCard
              label="Total profit"
              value={data.totals.profit == null ? '—' : money(data.totals.profit)}
              accent={data.totals.profit == null ? 'slate' : data.totals.profit >= 0 ? 'green' : 'red'}
              icon={<IconTrendUp size={17} />}
            />
          </>
        )}
      </div>

      <section className="card reports-chart-card" aria-labelledby="top-items-title">
        <div className="reports-card-heading reports-items-chart-heading">
          <div>
            <h2 id="top-items-title">Top 5 items</h2>
            <p>Highest performing products by the selected measure.</p>
          </div>
          <label className="reports-chart-select">
            <span className="sr-only">Rank top items by</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as ItemSort)}
            >
              {canViewFinancials && <option value="revenue">Revenue</option>}
              <option value="quantity">Quantity sold</option>
              {canViewFinancials && <option value="profit">Profit</option>}
            </select>
          </label>
        </div>
        {topItems.length === 0 ? (
          <p className="reports-chart-empty">No items match this search.</p>
        ) : (
          <div className="top-items-chart" role="list" aria-label={`Top items by ${sort}`}>
            {topItems.map((row, index) => {
              const metric = topMetric(row);
              const width = topMax > 0 && metric != null
                ? Math.max((Math.abs(metric) / topMax) * 100, metric !== 0 ? 2 : 0)
                : 0;
              const display = sort === 'quantity'
                ? `${row.quantity.toLocaleString()} units`
                : metric == null ? '—' : money(metric);
              return (
                <div className={`top-item-row ${sort === 'profit' && metric != null && metric < 0 ? 'is-negative' : ''}`} role="listitem" key={row.itemId}>
                  <span className="top-item-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="top-item-name">
                    <strong className="sinhala">{row.nameSi || row.nameEn}</strong>
                    <small>{row.nameEn} · {row.sku}</small>
                  </span>
                  <span className="top-item-track" aria-hidden="true">
                    <span style={{ width: `${width}%` }} />
                  </span>
                  <strong className="top-item-value">{display}</strong>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="card reports-table-card overflow-hidden">
        <div className="reports-table-heading">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Item performance
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {sorted.length} of {data.rows.length} items · sorted by{' '}
              {sort === 'revenue'
                ? 'revenue'
                : sort === 'quantity'
                  ? 'quantity sold'
                  : 'profit'}
            </p>
          </div>

          <div className="reports-table-actions">
            <label className="reports-search">
              <IconSearch size={15} aria-hidden="true" />
              <span className="sr-only">Search items</span>
              <input
                type="search"
                placeholder="Search name or SKU"
                value={itemQuery}
                onChange={(event) => setItemQuery(event.target.value)}
              />
            </label>
            <label htmlFor="item-sort" className="text-xs text-slate-500">
              Sort by
            </label>
            <select
              id="item-sort"
              className="form-input w-44"
              value={sort}
              onChange={(event) => setSort(event.target.value as ItemSort)}
            >
              {canViewFinancials && <option value="revenue">Revenue: highest</option>}
              <option value="quantity">Quantity: highest</option>
              {canViewFinancials && <option value="profit">Profit: highest</option>}
            </select>

            {canExport && (
              <button
                type="button"
                className="reports-export-button"
                onClick={handleExport}
                disabled={exporting}
              >
                <IconDownload size={14} />
                {exporting ? 'Preparing file…' : 'Export Excel'}
              </button>
            )}
          </div>
        </div>

        {data.rows.length === 0 ? (
          <div className="reports-inline-empty">
            <EmptyState
              icon={<IconBox size={28} />}
              title="No items sold in this period"
              description="Try another date range to see item performance."
            />
          </div>
        ) : sorted.length === 0 ? (
          <div className="reports-inline-empty">
            <EmptyState icon={<IconSearch size={26} />} title="No matching items" description="Try another item name or SKU." />
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className={`table-base reports-table ${canViewFinancials ? "min-w-[900px]" : "min-w-[680px]"}`}>
            <thead>
              <tr>
                <th>Sinhala name</th>
                <th>English name</th>
                <th>SKU</th>
                <th className="table-num">Qty sold</th>
                {canViewFinancials && <th className="table-num">Revenue</th>}
                {canViewFinancials && (
                  <>
                    <th className="table-num">Cost</th>
                    <th className="table-num">Profit</th>
                  </>
                )}
              </tr>
            </thead>

            <tbody>
              {sorted.map((row) => (
                <tr key={row.itemId}>
                  <td>
                    <div className="sinhala text-sm font-medium text-slate-900">
                      {row.nameSi || '—'}
                    </div>
                  </td>
                  <td className="text-sm text-slate-600">{row.nameEn}</td>
                  <td className="table-mono text-slate-500">{row.sku}</td>
                  <td className="table-num tabular-nums">
                    {row.quantity.toLocaleString()}
                  </td>
                  {canViewFinancials && <td className="table-num tabular-nums">{money(row.revenue ?? 0)}</td>}
                  {canViewFinancials && (
                    <>
                      <td className="table-num tabular-nums text-slate-500">
                        {row.cost == null ? '—' : money(row.cost)}
                      </td>
                      <td
                        className={`table-num tabular-nums font-semibold ${
                          row.profit == null ? 'text-slate-400' : row.profit >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {row.profit == null ? '—' : money(row.profit)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>

            <tfoot>
              <tr className="reports-total-row">
                <td colSpan={3} className="px-4 py-3 text-sm text-slate-900">Total</td>
                <td className="table-num tabular-nums">
                  {data.totals.quantity.toLocaleString()}
                </td>
                {canViewFinancials && <td className="table-num tabular-nums">{money(data.totals.revenue ?? 0)}</td>}
                {canViewFinancials && (
                  <>
                    <td className="table-num tabular-nums">
                      {data.totals.cost == null ? '—' : money(data.totals.cost)}
                    </td>
                    <td
                      className={`table-num tabular-nums ${
                        data.totals.profit == null
                          ? 'text-slate-500'
                          : data.totals.profit >= 0
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {data.totals.profit == null ? '—' : money(data.totals.profit)}
                    </td>
                  </>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Shared UI components
// ============================================================
function TabBtn({
  label,
  icon,
  active,
  onClick,
  id,
}: {
  label: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
  id: Tab;
}) {
  return (
    <button
      id={`report-tab-${id}`}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls="reports-panel"
      tabIndex={active ? 0 : -1}
      onClick={onClick}
      onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const tabs = Array.from(
          event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
        );
        const currentIndex = tabs.indexOf(event.currentTarget);
        const nextIndex = event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        tabs[nextIndex]?.click();
        tabs[nextIndex]?.focus();
      }}
      className={`reports-tab ${active ? 'is-active' : ''}`}
    >
      <span className="reports-tab-icon">
        {icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

function SummaryCard({
  label,
  value,
  accent = 'blue',
  icon,
}: {
  label: string;
  value: string;
  accent?: 'slate' | 'blue' | 'indigo' | 'green' | 'red' | 'amber';
  icon?: ReactNode;
}) {
  const accents = {
    slate: {
      icon: 'bg-slate-100 text-slate-600',
      value: 'text-slate-900',
      border: 'border-l-slate-400',
    },
    blue: {
      icon: 'bg-blue-50 text-blue-700',
      value: 'text-slate-900',
      border: 'border-l-blue-500',
    },
    indigo: {
      icon: 'bg-indigo-50 text-indigo-700',
      value: 'text-slate-900',
      border: 'border-l-indigo-500',
    },
    green: {
      icon: 'bg-emerald-50 text-emerald-700',
      value: 'text-emerald-700',
      border: 'border-l-emerald-500',
    },
    red: {
      icon: 'bg-red-50 text-red-700',
      value: 'text-red-700',
      border: 'border-l-red-500',
    },
    amber: {
      icon: 'bg-amber-50 text-amber-700',
      value: 'text-slate-900',
      border: 'border-l-amber-500',
    },
  };

  const style = accents[accent];

  return (
    <article className={`reports-summary-card reports-accent-${accent}`}>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="reports-summary-label">{label}</p>
          <p className={`reports-summary-value ${style.value}`}>
            {value}
          </p>
        </div>

        {icon && (
          <span className={`reports-summary-icon ${style.icon}`}>
            {icon}
          </span>
        )}
      </div>
    </article>
  );
}

function TableHeading({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="reports-table-titlebar">
      <h3>{title}</h3>
      <span>{subtitle}</span>
    </div>
  );
}

function SkeletonTable({
  cols,
  rows,
}: {
  cols: number;
  rows: number;
}) {
  return (
    <div className="reports-loading" aria-label="Loading report" role="status">
      <div className="reports-skeleton-summary">
        {Array.from({ length: Math.min(cols, 5) }, (_, index) => (
          <div className="reports-skeleton-card" key={index}>
            <span />
            <strong />
            <small />
          </div>
        ))}
      </div>
      <div className="reports-skeleton-table">
        {Array.from({ length: rows }, (_, row) => (
          <div className="reports-skeleton-row" key={row}>
            {Array.from({ length: Math.min(cols, 7) }, (_, col) => (
              <span className={col === 0 ? 'is-wide' : ''} key={col} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="reports-error">
      <div className="flex items-start gap-3">
        <span className="reports-error-icon">
          <IconWarning size={17} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">
            Couldn't load report
          </p>
          <p className="mt-1 break-words text-xs leading-5 text-slate-600">
            {message}
          </p>
          {onRetry && (
            <button type="button" className="reports-retry-button" onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

