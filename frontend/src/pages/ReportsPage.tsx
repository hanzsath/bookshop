
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import {
  IconReceipt,
  IconTrendUp,
  IconBox,
  IconWarning,
  IconDownload,
  IconCalendar,
  IconSearch,
} from '../components/icons';
import '../styles/ReportsPage.css';

type Tab = 'sales' | 'profit' | 'items';
type DatePreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';

type ItemSort = 'revenue' | 'quantity' | 'profit';

interface SalesByCompanyRow {
  companyId: string;
  companyName: string;
  companyCode: string;
  salesCount: number;
  itemsRevenue: number;
  packingRevenue: number;
  totalRevenue: number;
  avgSaleValue: number;
}

interface SalesResponse {
  rows: SalesByCompanyRow[];
  totals: {
    salesCount: number;
    itemsRevenue: number;
    packingRevenue: number;
    totalRevenue: number;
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
  margins: {
    grossMarginPct: number;
    operatingMarginPct: number;
  };
}

interface ItemRow {
  itemId: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  quantity: number;
  revenue: number;
  cost?: number;
  profit?: number;
  marginPct?: number;
}

interface ItemsResponse {
  rows: ItemRow[];
  totals: {
    quantity: number;
    revenue: number;
    cost?: number;
    profit?: number;
  };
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
  const canViewProfit = user?.role === 'superadmin' || user?.role === 'admin';
  const [tab, setTab] = useState<Tab>('sales');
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
          key={`${tab}-${from}-${to}`}
          role="tabpanel"
          aria-labelledby={`report-tab-${tab}`}
        >
          {tab === 'sales' && <SalesTab from={from} to={to} />}
          {tab === 'profit' && canViewProfit && <ProfitTab from={from} to={to} />}
          {tab === 'items' && <ItemsTab from={from} to={to} />}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Sales by company
// ============================================================
function SalesTab({ from, to }: { from: string; to: string }) {
  const toast = useToast();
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

  if (loading) return <SkeletonTable cols={6} rows={5} />;
  if (err) return <ErrorBox message={err} onRetry={() => setRetryKey((key) => key + 1)} />;
  if (!data) return null;

  const revenueRows = [...data.rows].sort((a, b) => b.totalRevenue - a.totalRevenue);
  const maxRevenue = Math.max(0, ...revenueRows.map((row) => row.totalRevenue));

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
          value={money(data.totals.itemsRevenue)}
          accent="blue"
        />
        <SummaryCard
          label="Packing revenue"
          value={money(data.totals.packingRevenue)}
          accent="amber"
        />
        <SummaryCard
          label="Total revenue"
          value={money(data.totals.totalRevenue)}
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
          <span className="reports-chart-total">{money(data.totals.totalRevenue)}</span>
        </div>
        <div className="company-revenue-chart" role="list" aria-label="Revenue by company, highest first">
          {revenueRows.map((row, index) => {
            const width = maxRevenue > 0
              ? Math.max((row.totalRevenue / maxRevenue) * 100, row.totalRevenue > 0 ? 2 : 0)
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
                <strong className="company-revenue-value">{money(row.totalRevenue)}</strong>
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
                <th className="table-num">Avg. sale</th>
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
                    {money(row.itemsRevenue)}
                  </td>
                  <td className="table-num tabular-nums text-slate-500">
                    {money(row.packingRevenue)}
                  </td>
                  <td className="table-num tabular-nums font-semibold text-slate-900">
                    {money(row.totalRevenue)}
                  </td>
                  <td className="table-num tabular-nums text-slate-600">
                    {money(row.avgSaleValue)}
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
                  {money(data.totals.itemsRevenue)}
                </td>
                <td className="table-num tabular-nums">
                  {money(data.totals.packingRevenue)}
                </td>
                <td className="table-num tabular-nums text-slate-900">
                  {money(data.totals.totalRevenue)}
                </td>
                <td />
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
      <div className="reports-summary-grid reports-summary-five">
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
          label="Operating profit"
          value={money(data.operatingProfit)}
          accent={data.operatingProfit >= 0 ? 'green' : 'red'}
        />
        <SummaryCard
          label="Operating margin"
          value={`${data.margins.operatingMarginPct.toFixed(1)}%`}
          accent="indigo"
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

        <div className="profit-margin-grid">
          <MarginBar label="Gross margin" value={data.margins.grossMarginPct} />
          <MarginBar label="Operating margin" value={data.margins.operatingMarginPct} />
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

function MarginBar({ label, value }: { label: string; value: number }) {
  const width = Math.min(Math.max(Math.abs(value), 0), 100);

  return (
    <div className={`margin-indicator ${value < 0 ? 'is-negative' : ''}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">{label}</span>
        <span
          className={`text-sm font-semibold tabular-nums ${
            value >= 0 ? 'text-emerald-700' : 'text-red-700'
          }`}
        >
          {value.toFixed(1)}%
        </span>
      </div>
      <div className="margin-track" aria-hidden="true">
        <div
          className="margin-fill"
          style={{ width: `${width / 2}%` }}
        />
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
  const [sort, setSort] = useState<ItemSort>('revenue');
  const [itemQuery, setItemQuery] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  const canViewFinancials =
    user?.role === 'superadmin' || user?.role === 'admin';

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
      if (sort === 'profit') return (b.profit ?? 0) - (a.profit ?? 0);
      return b.revenue - a.revenue;
    });
  }, [data, sort, itemQuery]);

  const topItems = sorted.slice(0, 5);
  const topMetric = (row: ItemRow) =>
    sort === 'quantity' ? row.quantity : sort === 'profit' ? (row.profit ?? 0) : row.revenue;
  const topMax = Math.max(0, ...topItems.map((row) => Math.abs(topMetric(row))));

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
        <SummaryCard
          label="Revenue"
          value={money(data.totals.revenue)}
          accent="blue"
        />
        {canViewFinancials && (
          <>
            <SummaryCard
              label="Total cost"
              value={money(data.totals.cost ?? 0)}
              accent="amber"
            />
            <SummaryCard
              label="Total profit"
              value={money(data.totals.profit ?? 0)}
              accent={(data.totals.profit ?? 0) >= 0 ? 'green' : 'red'}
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
              <option value="revenue">Revenue</option>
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
              const width = topMax > 0 ? Math.max((Math.abs(metric) / topMax) * 100, metric !== 0 ? 2 : 0) : 0;
              const display = sort === 'quantity'
                ? `${row.quantity.toLocaleString()} units`
                : money(metric);
              return (
                <div className={`top-item-row ${sort === 'profit' && metric < 0 ? 'is-negative' : ''}`} role="listitem" key={row.itemId}>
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
              <option value="revenue">Revenue: highest</option>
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
          <table className={`table-base reports-table ${canViewFinancials ? "min-w-[980px]" : "min-w-[680px]"}`}>
            <thead>
              <tr>
                <th>Sinhala name</th>
                <th>English name</th>
                <th>SKU</th>
                <th className="table-num">Qty sold</th>
                <th className="table-num">Revenue</th>
                {canViewFinancials && (
                  <>
                    <th className="table-num">Cost</th>
                    <th className="table-num">Profit</th>
                    <th className="table-num">Margin</th>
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
                  <td className="table-num tabular-nums">
                    {money(row.revenue)}
                  </td>
                  {canViewFinancials && (
                    <>
                      <td className="table-num tabular-nums text-slate-500">
                        {money(row.cost ?? 0)}
                      </td>
                      <td
                        className={`table-num tabular-nums font-semibold ${
                          (row.profit ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {money(row.profit ?? 0)}
                      </td>
                      <td
                        className={`table-num tabular-nums text-xs ${
                          (row.marginPct ?? 0) >= 0 ? 'text-slate-500' : 'text-red-600'
                        }`}
                      >
                        {(row.marginPct ?? 0).toFixed(1)}%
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
                <td className="table-num tabular-nums">
                  {money(data.totals.revenue)}
                </td>
                {canViewFinancials && (
                  <>
                    <td className="table-num tabular-nums">
                      {money(data.totals.cost ?? 0)}
                    </td>
                    <td
                      className={`table-num tabular-nums ${
                        (data.totals.profit ?? 0) >= 0
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {money(data.totals.profit ?? 0)}
                    </td>
                    <td />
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

