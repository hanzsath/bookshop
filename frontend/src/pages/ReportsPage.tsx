
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Badge from '../components/ui/Badge';
import { useToast } from '../components/ui/Toast';
import {
  IconReceipt,
  IconTrendUp,
  IconBox,
  IconWarning,
  IconDownload,
} from '../components/icons';

type Tab = 'sales' | 'profit' | 'items' | 'stock';

type StockFilter = 'all' | 'ok' | 'low' | 'out';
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
  cost: number;
  profit: number;
  marginPct: number;
}

interface ItemsResponse {
  rows: ItemRow[];
  totals: {
    quantity: number;
    revenue: number;
    cost: number;
    profit: number;
  };
}

interface StockRow {
  itemId: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  lowStockThreshold: number;
  stockValueAtCost: number;
  stockValueAtSelling: number;
  status: 'out' | 'low' | 'ok';
}

interface StockResponse {
  rows: StockRow[];
  totals: {
    itemCount: number;
    quantity: number;
    stockValueAtCost: number;
    stockValueAtSelling: number;
  };
}

function defaultFrom(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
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
  const [tab, setTab] = useState<Tab>('sales');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);

  const invalidRange = from > to;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        subtitle="Track sales, profitability, item performance and stock."
      />

      {/* Report navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <TabBtn
          label="Sales"
          description="By company"
          icon={<IconReceipt size={16} />}
          active={tab === 'sales'}
          onClick={() => setTab('sales')}
        />
        <TabBtn
          label="Profit"
          description="Financial summary"
          icon={<IconTrendUp size={16} />}
          active={tab === 'profit'}
          onClick={() => setTab('profit')}
        />
        <TabBtn
          label="Items"
          description="Performance"
          icon={<IconBox size={16} />}
          active={tab === 'items'}
          onClick={() => setTab('items')}
        />
        <TabBtn
          label="Stock"
          description="Inventory status"
          icon={<IconWarning size={16} />}
          active={tab === 'stock'}
          onClick={() => setTab('stock')}
        />
      </div>

      {/* Date range */}
      {tab !== 'stock' && (
        <div className="card card-pad">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Report period
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Choose the dates for this report.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:flex">
              <div>
                <label className="form-label" htmlFor="report-from">
                  From
                </label>
                <input
                  id="report-from"
                  type="date"
                  className="form-input sm:w-44"
                  value={from}
                  max={to}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </div>

              <div>
                <label className="form-label" htmlFor="report-to">
                  To
                </label>
                <input
                  id="report-to"
                  type="date"
                  className="form-input sm:w-44"
                  value={to}
                  min={from}
                  onChange={(event) => setTo(event.target.value)}
                />
              </div>
            </div>
          </div>

          {invalidRange && (
            <p className="mt-3 text-xs font-medium text-red-600">
              The end date must be on or after the start date.
            </p>
          )}
        </div>
      )}

      {invalidRange && tab !== 'stock' ? (
        <ErrorBox message="Choose a valid date range to load this report." />
      ) : (
        <>
          {tab === 'sales' && <SalesTab from={from} to={to} />}
          {tab === 'profit' && <ProfitTab from={from} to={to} />}
          {tab === 'items' && <ItemsTab from={from} to={to} />}
          {tab === 'stock' && <StockTab />}
        </>
      )}
    </div>
  );
}

// ============================================================
// Sales by company
// ============================================================
function SalesTab({ from, to }: { from: string; to: string }) {
  const [data, setData] = useState<SalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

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
  }, [from, to]);

  if (loading) return <SkeletonTable cols={6} rows={5} />;
  if (err) return <ErrorBox message={err} />;

  if (!data || data.rows.length === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={<IconReceipt size={30} />}
          title="No sales in this period"
          description="Try selecting a different date range."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Completed sales"
          value={data.totals.salesCount.toLocaleString()}
          accent="blue"
          icon={<IconReceipt size={17} />}
        />
        <SummaryCard
          label="Items revenue"
          value={money(data.totals.itemsRevenue)}
          accent="indigo"
        />
        <SummaryCard
          label="Total revenue"
          value={money(data.totals.totalRevenue)}
          accent="green"
          icon={<IconTrendUp size={17} />}
        />
      </div>

      <div className="card overflow-hidden">
        <TableHeading
          title="Sales by company"
          subtitle={`${data.rows.length} compan${data.rows.length === 1 ? 'y' : 'ies'}`}
        />

        <div className="overflow-x-auto">
          <table className="table-base">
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
              <tr className="bg-slate-50 font-semibold">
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
  }, [from, to]);

  if (loading) return <SkeletonTable cols={4} rows={6} />;
  if (err) return <ErrorBox message={err} />;
  if (!data) return null;

  const financialRows = [
    {
      label: `Items revenue (${data.salesCount} sales)`,
      value: data.itemsRevenue,
      kind: 'normal' as const,
    },
    {
      label: 'Cost of goods sold',
      value: -data.cogs,
      kind: 'expense' as const,
    },
    {
      label: 'Gross profit',
      value: data.grossProfit,
      kind: 'total' as const,
    },
  ];

  const operatingRows = [
    {
      label: 'Gross profit',
      value: data.grossProfit,
      kind: 'normal' as const,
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

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Items revenue"
          value={money(data.itemsRevenue)}
          accent="blue"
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

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card card-pad">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Revenue & cost
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Sales income less product costs
              </p>
            </div>
            <span className="rounded-lg bg-blue-50 p-2 text-blue-700">
              <IconReceipt size={18} />
            </span>
          </div>

          <div className="space-y-4">
            {financialRows.map((row) => (
              <FinancialRow
                key={row.label}
                label={row.label}
                value={row.value}
                kind={row.kind}
              />
            ))}
          </div>

          <MarginBar
            label="Gross margin"
            value={data.margins.grossMarginPct}
          />
        </div>

        <div className="card card-pad">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Operating result
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Profit after expenses
              </p>
            </div>
            <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
              <IconTrendUp size={18} />
            </span>
          </div>

          <div className="space-y-4">
            {operatingRows.map((row) => (
              <FinancialRow
                key={row.label}
                label={row.label}
                value={row.value}
                kind={row.kind}
              />
            ))}
          </div>

          <MarginBar
            label="Operating margin"
            value={data.margins.operatingMarginPct}
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-xs leading-5 text-slate-600">
          <span className="font-semibold text-slate-800">Calculation notes:</span>{' '}
          Profit uses completed sales only; voided sales are excluded. Product
          costs use the cost snapshot recorded on each sale line. Salary
          expenses include entries marked paid within the selected period.
        </p>
      </div>
    </div>
  );
}

function FinancialRow({
  label,
  value,
  kind,
}: {
  label: string;
  value: number;
  kind: 'normal' | 'income' | 'expense' | 'total';
}) {
  const isTotal = kind === 'total';
  const tone =
    kind === 'expense'
      ? 'text-red-700'
      : kind === 'income' || (isTotal && value >= 0)
        ? 'text-emerald-700'
        : isTotal
          ? 'text-red-700'
          : 'text-slate-900';

  return (
    <div
      className={`flex items-start justify-between gap-4 ${
        isTotal ? 'border-t border-slate-200 pt-3' : ''
      }`}
    >
      <span
        className={`text-sm ${
          isTotal ? 'font-semibold text-slate-900' : 'text-slate-600'
        }`}
      >
        {label}
      </span>
      <span
        className={`shrink-0 text-right tabular-nums ${
          isTotal ? 'text-sm font-semibold' : 'text-sm'
        } ${tone}`}
      >
        {money(value)}
      </span>
    </div>
  );
}

function MarginBar({ label, value }: { label: string; value: number }) {
  const width = Math.min(Math.max(Math.abs(value), 0), 100);

  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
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
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${
            value >= 0 ? 'bg-emerald-500' : 'bg-red-500'
          }`}
          style={{ width: `${width}%` }}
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
  const [exporting, setExporting] = useState(false);

  const canExport =
    user?.role === 'superadmin' || user?.role === 'admin';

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
  }, [from, to]);

  const sorted = useMemo(() => {
    if (!data) return [];

    return [...data.rows].sort((a, b) => {
      if (sort === 'quantity') return b.quantity - a.quantity;
      if (sort === 'profit') return b.profit - a.profit;
      return b.revenue - a.revenue;
    });
  }, [data, sort]);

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
  if (err) return <ErrorBox message={err} />;

  if (!data || data.rows.length === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={<IconBox size={30} />}
          title="No items sold in this period"
          description="Items will appear here once completed sales are recorded."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Items sold"
          value={data.totals.quantity.toLocaleString()}
          accent="blue"
          icon={<IconBox size={17} />}
        />
        <SummaryCard
          label="Revenue"
          value={money(data.totals.revenue)}
          accent="indigo"
        />
        <SummaryCard
          label="Total cost"
          value={money(data.totals.cost)}
          accent="amber"
        />
        <SummaryCard
          label="Total profit"
          value={money(data.totals.profit)}
          accent={data.totals.profit >= 0 ? 'green' : 'red'}
          icon={<IconTrendUp size={17} />}
        />
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Item performance
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {data.rows.length} items · sorted by{' '}
              {sort === 'revenue'
                ? 'revenue'
                : sort === 'quantity'
                  ? 'quantity sold'
                  : 'profit'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              <option value="profit">Profit: highest</option>
            </select>

            {canExport && (
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={handleExport}
                disabled={exporting}
              >
                <IconDownload size={14} />
                {exporting ? 'Exporting…' : 'Export Excel'}
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Item</th>
                <th>SKU</th>
                <th className="table-num">Qty sold</th>
                <th className="table-num">Revenue</th>
                <th className="table-num">Cost</th>
                <th className="table-num">Profit</th>
                <th className="table-num">Margin</th>
              </tr>
            </thead>

            <tbody>
              {sorted.map((row) => (
                <tr key={row.itemId}>
                  <td>
                    <div className="sinhala text-sm font-medium text-slate-900">
                      {row.nameSi || '—'}
                    </div>
                    <div className="text-xs text-slate-500">
                      {row.nameEn}
                    </div>
                  </td>
                  <td className="table-mono text-slate-500">{row.sku}</td>
                  <td className="table-num tabular-nums">
                    {row.quantity.toLocaleString()}
                  </td>
                  <td className="table-num tabular-nums">
                    {money(row.revenue)}
                  </td>
                  <td className="table-num tabular-nums text-slate-500">
                    {money(row.cost)}
                  </td>
                  <td
                    className={`table-num tabular-nums font-semibold ${
                      row.profit >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {money(row.profit)}
                  </td>
                  <td
                    className={`table-num tabular-nums text-xs ${
                      row.marginPct >= 0 ? 'text-slate-500' : 'text-red-600'
                    }`}
                  >
                    {row.marginPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>

            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td className="px-4 py-3 text-sm text-slate-900">Total</td>
                <td />
                <td className="table-num tabular-nums">
                  {data.totals.quantity.toLocaleString()}
                </td>
                <td className="table-num tabular-nums">
                  {money(data.totals.revenue)}
                </td>
                <td className="table-num tabular-nums">
                  {money(data.totals.cost)}
                </td>
                <td
                  className={`table-num tabular-nums ${
                    data.totals.profit >= 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                >
                  {money(data.totals.profit)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Stock report
// ============================================================
function StockTab() {
  const [data, setData] = useState<StockResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<StockFilter>('all');

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setErr(null);

    api
      .get<StockResponse>(`/reports/stock?filter=${filter}`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((error) => {
        if (!cancelled) setErr(error.message || 'Failed to load stock report');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filter]);

  if (loading) return <SkeletonTable cols={6} rows={6} />;
  if (err) return <ErrorBox message={err} />;
  if (!data) return null;

  const filters: {
    value: StockFilter;
    label: string;
    activeClass: string;
  }[] = [
    {
      value: 'all',
      label: 'All stock',
      activeClass: 'bg-slate-800 text-white border-slate-800',
    },
    {
      value: 'ok',
      label: 'In stock',
      activeClass: 'bg-emerald-600 text-white border-emerald-600',
    },
    {
      value: 'low',
      label: 'Low stock',
      activeClass: 'bg-amber-500 text-white border-amber-500',
    },
    {
      value: 'out',
      label: 'Out of stock',
      activeClass: 'bg-red-600 text-white border-red-600',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Inventory overview
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Current quantities and stock valuation.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              aria-pressed={filter === item.value}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                filter === item.value
                  ? item.activeClass
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Items"
          value={data.totals.itemCount.toLocaleString()}
          accent="blue"
          icon={<IconBox size={17} />}
        />
        <SummaryCard
          label="Total units"
          value={data.totals.quantity.toLocaleString()}
          accent="indigo"
        />
        <SummaryCard
          label="Stock value at cost"
          value={money(data.totals.stockValueAtCost)}
          accent="green"
        />
      </div>

      {data.rows.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<IconBox size={30} />}
            title="No items match this filter"
            description="Try selecting another stock status."
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <TableHeading
            title="Stock details"
            subtitle={`${data.rows.length} items shown`}
          />

          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>SKU</th>
                  <th className="table-num">Quantity</th>
                  <th className="table-num">Low at</th>
                  <th className="table-num">Value at cost</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.itemId}>
                    <td>
                      <div className="sinhala text-sm font-medium text-slate-900">
                        {row.nameSi || '—'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {row.nameEn}
                      </div>
                    </td>
                    <td className="table-mono text-slate-500">{row.sku}</td>
                    <td
                      className={`table-num tabular-nums font-semibold ${
                        row.status === 'out'
                          ? 'text-red-700'
                          : row.status === 'low'
                            ? 'text-amber-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {row.quantity.toLocaleString()}
                    </td>
                    <td className="table-num tabular-nums text-slate-500">
                      {row.lowStockThreshold.toLocaleString()}
                    </td>
                    <td className="table-num tabular-nums text-slate-600">
                      {money(row.stockValueAtCost)}
                    </td>
                    <td>
                      <Badge
                        tone={
                          row.status === 'out'
                            ? 'danger'
                            : row.status === 'low'
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {row.status === 'out'
                          ? 'Out of stock'
                          : row.status === 'low'
                            ? 'Low stock'
                            : 'In stock'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Shared UI components
// ============================================================
function TabBtn({
  label,
  description,
  icon,
  active,
  onClick,
}: {
  label: string;
  description: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
        active
          ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
      }`}
    >
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
          active
            ? 'bg-white/15 text-white'
            : 'bg-slate-100 text-slate-600'
        }`}
      >
        {icon}
      </span>

      <span>
        <span className="block whitespace-nowrap text-sm font-semibold">
          {label}
        </span>
        <span
          className={`mt-0.5 block whitespace-nowrap text-[11px] ${
            active ? 'text-white/80' : 'text-slate-500'
          }`}
        >
          {description}
        </span>
      </span>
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
  accent?: 'blue' | 'indigo' | 'green' | 'red' | 'amber';
  icon?: ReactNode;
}) {
  const accents = {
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
    <div
      className={`card card-pad border-l-[3px] ${style.border}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p
            className={`mt-2 break-words text-xl font-semibold tracking-tight tabular-nums ${style.value}`}
          >
            {value}
          </p>
        </div>

        {icon && (
          <span className={`rounded-lg p-2 ${style.icon}`}>
            {icon}
          </span>
        )}
      </div>
    </div>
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
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <span className="text-xs text-slate-500">{subtitle}</span>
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
    <div className="card overflow-hidden">
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, row) => (
          <div
            key={row}
            className="flex animate-pulse items-center gap-4 p-4"
          >
            {Array.from({ length: cols }, (_, col) => (
              <div
                key={col}
                className={`h-4 rounded bg-slate-100 ${
                  col === 0 ? 'flex-1' : 'w-20 shrink-0'
                }`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="card card-pad border-red-200 bg-red-50">
      <div className="flex items-start gap-3">
        <span className="rounded-lg bg-red-100 p-2 text-red-700">
          <IconWarning size={17} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-red-800">
            Couldn't load report
          </p>
          <p className="mt-1 break-words text-xs leading-5 text-red-700">
            {message}
          </p>
        </div>
      </div>
    </div>
  );
}

