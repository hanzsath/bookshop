import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { useAuth } from '../lib/auth';
import { initials } from '../lib/companyColor';
import { getStudentDisplayName } from '../lib/student-name';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import './SalesPage.css';
import {
  IconReceipt,
  IconPlus,
  IconWarning,
  IconPrint,
  IconTrash,
  IconCheck,
} from '../components/icons';

interface SaleListItem {
  id: string;
  saleNumber: string;
  grandTotal: string;
  subtotal: string;
  packingCharge: string;
  status: 'draft' | 'completed' | 'void';
  canEdit: boolean;
  createdAt: string;
  completedAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  student: {
    fullName: string;
    studentNumber: string;
    barcode: string | null;
    company: { name: string; code: string };
  };
  items: {
    id: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    item: { nameEn: string; sku: string };
  }[];
}

type Filter = 'all' | 'completed' | 'void';
type SalesListResponse = {
  items?: SaleListItem[];
  total?: number;
  limit?: number;
  offset?: number;
  counts?: { all: number; completed: number; void: number };
  completedValue?: string;
};
type SalesCounts = { all: number | null; completed: number | null; void: number | null };

const PAGE_SIZE_OPTIONS = [20, 50, 100];
const DEFAULT_PAGE_SIZE = 50;

export default function SalesPage() {
  const { active, loading } = useCompany();
  const { user } = useAuth();
  const toast = useToast();

  const [sales, setSales] = useState<SaleListItem[]>([]);
  const [fetching, setFetching] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<SalesCounts>({ all: 0, completed: 0, void: 0 });
  const [completedValue, setCompletedValue] = useState<string | null>('0.00');
  const [reloadKey, setReloadKey] = useState(0);

  const [voidTarget, setVoidTarget] = useState<SaleListItem | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [exportingSaleId, setExportingSaleId] = useState<string | null>(null);

  const canVoid = user?.role === 'superadmin' || user?.role === 'admin';

  useEffect(() => {
    let cancelled = false;

    if (!active) {
      setSales([]);
      setTotal(0);
      setCounts({ all: 0, completed: 0, void: 0 });
      setCompletedValue('0.00');
      setFetching(false);
      return () => {
        cancelled = true;
      };
    }

    setFetching(true);
    const params = new URLSearchParams({
      companyId: active.id,
      status: filter,
      limit: String(pageSize),
      offset: String(offset),
    });

    void api.get<SalesListResponse | SaleListItem[]>(`/sales?${params.toString()}`)
      .then((response) => {
        if (cancelled) return;
        const isLegacyResponse = Array.isArray(response);
        const allRows = isLegacyResponse ? response : response.items ?? [];
        const filteredRows = isLegacyResponse && filter !== 'all'
          ? allRows.filter((sale) => sale.status === filter)
          : allRows;
        const responseTotal = isLegacyResponse
          ? filteredRows.length
          : typeof response.total === 'number' && Number.isFinite(response.total)
            ? response.total
            : filteredRows.length;
        const pageRows = isLegacyResponse
          ? filteredRows.slice(offset, offset + pageSize)
          : filteredRows;
        const lastOffset = responseTotal === 0
          ? 0
          : Math.floor((responseTotal - 1) / pageSize) * pageSize;
        if (offset > 0 && offset > lastOffset) {
          setOffset(lastOffset);
          return;
        }
        setSales(pageRows);
        setTotal(responseTotal);
        const responseCounts = !isLegacyResponse
          && typeof response.counts?.all === 'number'
          && typeof response.counts.completed === 'number'
          && typeof response.counts.void === 'number'
          ? response.counts
          : undefined;
        setCounts(responseCounts ?? {
          all: isLegacyResponse ? allRows.length : filter === 'all' ? responseTotal : null,
          completed: isLegacyResponse
            ? allRows.filter((sale) => sale.status === 'completed').length
            : filter === 'completed' ? responseTotal : null,
          void: isLegacyResponse
            ? allRows.filter((sale) => sale.status === 'void').length
            : filter === 'void' ? responseTotal : null,
        });
        const serverCompletedValue = isLegacyResponse ? undefined : response.completedValue;
        setCompletedValue(serverCompletedValue ?? (
          isLegacyResponse
            ? allRows
                .filter((sale) => sale.status === 'completed')
                .reduce((sum, sale) => sum + Number(sale.grandTotal || 0), 0)
                .toFixed(2)
            : null
        ));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSales([]);
        setTotal(0);
        setCounts({ all: 0, completed: 0, void: 0 });
        setCompletedValue('0.00');
        toast.error(error instanceof Error ? error.message : 'Failed to load sales');
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, filter, offset, pageSize, reloadKey]);

  function openVoid(sale: SaleListItem) {
    setVoidTarget(sale);
    setVoidReason('');
  }

  async function exportBill(sale: SaleListItem) {
    if (exportingSaleId) return;

    setExportingSaleId(sale.id);
    try {
      const response = await fetch(`/api/sales/${encodeURIComponent(sale.id)}/pdf`, {
        credentials: 'include',
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Could not export the bill PDF.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1]
        || `Invoice-${sale.saleNumber}.pdf`;
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');

      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      toast.success(`Bill ${sale.saleNumber} exported.`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Could not export the bill PDF.');
    } finally {
      setExportingSaleId(null);
    }
  }

  async function submitVoid() {
    if (!voidTarget || voiding) return;

    const reason = voidReason.trim();

    if (!reason) {
      toast.error('Void reason is required');
      return;
    }

    setVoiding(true);

    try {
      await api.post(`/sales/${voidTarget.id}/void`, { reason });

      toast.success(`Sale ${voidTarget.saleNumber} voided`);
      setVoidTarget(null);
      setVoidReason('');

      setReloadKey((current) => current + 1);
    } catch (e: any) {
      toast.error(e.message || 'Failed to void sale');
    } finally {
      setVoiding(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading...</div>;
  }

  if (!active) return <Navigate to="/" replace />;

  const filterOptions: {
    key: Filter;
    label: string;
    count: number | null;
  }[] = [
    { key: 'all', label: 'All bills', count: counts.all },
    { key: 'completed', label: 'Completed', count: counts.completed },
    { key: 'void', label: 'Voided', count: counts.void },
  ];

  const actionButtonClass =
    'inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1';

  return (
    <div className="sales-page space-y-5">
      <PageHeader
        title={`Sales — ${active.name}`}
        subtitle="Bills and sales history for this company."
        actions={
          <Link
            to="/sales/new"
            className="btn-primary inline-flex items-center gap-2"
          >
            <IconPlus size={16} />
            New sale
          </Link>
        }
      />

      {/* Overview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card sales-overview-card p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">
              Total bills
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <IconReceipt size={18} />
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {counts.all ?? '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            All recorded sales
          </p>
        </div>

        <div className="card sales-overview-card p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">
              Completed bills
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <IconCheck size={18} />
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-emerald-700">
            {counts.completed ?? '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Successfully completed
          </p>
        </div>

        <div className="card sales-overview-card p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">
              Completed sales value
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <span className="text-sm font-bold">Rs</span>
            </span>
          </div>
          <div className="mt-2 break-words text-2xl font-semibold tracking-tight text-slate-900">
            {completedValue === null ? '—' : Number(completedValue).toLocaleString('en-LK', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Excludes voided sales
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="sales-filters flex flex-wrap gap-2.5">
        {filterOptions.map((option) => {
          const selected = filter === option.key;

          const colorClass =
            option.key === 'completed'
              ? selected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-200'
              : option.key === 'void'
                ? selected
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-red-200'
                : selected
                  ? 'border-slate-200 bg-slate-100 text-slate-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300';

          return (
            <button
              key={option.key}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setFilter(option.key);
                setOffset(0);
              }}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${colorClass}`}
            >
              {option.label}
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                  selected
                    ? 'bg-white/20'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {option.count ?? '—'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sales table */}
      <div className="sales-table-card card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Sales history
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {total} {total === 1 ? 'bill' : 'bills'}
              {filter !== 'all' ? ` · ${filter === 'void' ? 'voided' : filter}` : ''}
            </p>
          </div>
        </div>

        {fetching ? (
          <div className="space-y-4 p-5" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="flex animate-pulse items-center gap-4"
              >
                <div className="h-9 w-9 rounded-full bg-slate-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded bg-slate-100" />
                  <div className="h-3 w-24 rounded bg-slate-100" />
                </div>
                <div className="h-4 w-20 rounded bg-slate-100" />
                <div className="h-7 w-24 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : sales.length === 0 ? (
          <EmptyState
            icon={<IconReceipt size={30} />}
            title={
              filter === 'void'
                ? 'No voided bills'
                : filter === 'completed'
                  ? 'No completed bills'
                  : 'No sales yet'
            }
            description={
              filter === 'all'
                ? 'New bills will appear here after you create a sale.'
                : `There are no ${filter === 'void' ? 'voided' : 'completed'} bills for this company.`
            }
          />
        ) : (
          <div className="sales-table-scroll overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Invoice / Sale number</th>
                  <th>Student number</th>
                  <th>Barcode number</th>
                  <th className="table-num">Total</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>

              <tbody>
                {sales.map((sale) => {
                  const isVoid = sale.status === 'void';
                  const isCompleted = sale.status === 'completed';

                  return (
                    <tr
                      key={sale.id}
                      className={isVoid ? 'bg-red-50/30' : ''}
                    >
                      <td className="sales-invoice-cell">
                        <Link
                          to={`/sales/${sale.id}`}
                          className={`font-mono text-sm font-semibold transition-colors hover:underline ${
                            isVoid
                              ? 'text-red-700'
                              : 'text-slate-800 hover:text-brand-700'
                          }`}
                        >
                          {sale.saleNumber}
                        </Link>
                        <div className="mt-0.5 text-xs text-slate-400">
                          {sale.items.length}{' '}
                          {sale.items.length === 1 ? 'item' : 'items'}
                        </div>
                      </td>

                      <td className="sales-identity-cell font-mono text-xs text-slate-700" title={sale.student.studentNumber}>
                        {sale.student.studentNumber}
                      </td>

                      <td className="sales-identity-cell font-mono text-xs text-slate-600" title={sale.student.barcode || 'No barcode'}>
                        {sale.student.barcode || <span className="font-sans text-slate-400">—</span>}
                      </td>

                      <td className="table-num">
                        <span
                          className={`font-semibold tabular-nums ${
                            isVoid
                              ? 'text-slate-400 line-through'
                              : 'text-slate-900'
                          }`}
                        >
                          Rs{' '}
                          {Number(sale.grandTotal).toLocaleString('en-LK', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`sales-status inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                            isVoid
                              ? 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10'
                              : isCompleted
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/10'
                                : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10'
                          }`}
                        >
                          {isVoid ? (
                            <IconWarning size={12} />
                          ) : (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isCompleted ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            />
                          )}
                          {isVoid
                            ? 'Voided'
                            : isCompleted
                              ? 'Completed'
                              : 'Draft'}
                        </span>
                      </td>

                      <td className="whitespace-nowrap text-xs text-slate-500">
                        {new Date(sale.createdAt).toLocaleDateString('en-LK', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>

                      <td className="sales-actions-cell">
                        <div className="flex flex-nowrap items-center justify-end gap-1">
                          <Link
                            to={`/sales/${sale.id}`}
                            className={`${actionButtonClass} border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 focus:ring-slate-300`}
                            title="View bill"
                          >
                            View
                          </Link>

                          <button
                            type="button"
                            className={`${actionButtonClass} border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 focus:ring-indigo-400 disabled:cursor-wait disabled:opacity-60`}
                            onClick={() => void exportBill(sale)}
                            disabled={exportingSaleId !== null}
                            title={exportingSaleId === sale.id ? 'Exporting bill' : 'Download bill PDF'}
                            aria-label={`Print bill ${sale.saleNumber}`}
                          >
                            <IconPrint size={14} />
                            {exportingSaleId === sale.id ? 'Exporting' : 'Print'}
                          </button>

                          {sale.canEdit && !isVoid && (
                            <Link
                              to={`/sales/${sale.id}/edit`}
                              className={`${actionButtonClass} border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 focus:ring-emerald-400`}
                              title="Edit sale"
                              aria-label={`Edit sale ${sale.saleNumber}`}
                            >
                              Edit
                            </Link>
                          )}

                          {canVoid && !isVoid && (
                            <button
                              type="button"
                              className={`${actionButtonClass} border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100 focus:ring-red-400`}
                              onClick={() => openVoid(sale)}
                              title="Void sale"
                              aria-label={`Void sale ${sale.saleNumber}`}
                            >
                              <IconTrash size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!fetching && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            <p className="text-xs text-slate-500">
              Showing {total === 0 ? 0 : offset + 1}–{Math.min(offset + sales.length, total)} of {total} records
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="sales-page-size" className="text-xs text-slate-500">Per page</label>
              <select
                id="sales-page-size"
                className="form-input h-9 w-[84px] py-1 text-xs"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setOffset(0);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                disabled={fetching || offset === 0}
              >
                Previous
              </button>
              <span className="min-w-[88px] text-center text-xs text-slate-600">
                Page {Math.floor(offset / pageSize) + 1} of {Math.max(1, Math.ceil(total / pageSize))}
              </span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setOffset((current) => current + pageSize)}
                disabled={fetching || offset + pageSize >= total}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Void sale modal */}
      <Modal
        open={!!voidTarget}
        onClose={() => !voiding && setVoidTarget(null)}
        title={voidTarget ? `Void ${voidTarget.saleNumber}` : 'Void sale'}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setVoidTarget(null)}
              disabled={voiding}
            >
              Cancel
            </button>

            <button
              type="button"
              className="btn-danger"
              onClick={() => void submitVoid()}
              disabled={voiding || !voidReason.trim()}
            >
              {voiding ? 'Voiding...' : 'Confirm void'}
            </button>
          </>
        }
      >
        {voidTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3">
              <IconWarning
                size={18}
                className="mt-0.5 shrink-0 text-red-600"
              />
              <div className="text-sm text-red-800">
                <p className="font-semibold">Void this bill?</p>
                <p className="mt-1 text-xs leading-relaxed text-red-700">
                  This action cannot be undone. The sale will be marked void
                  and its items will be returned to stock according to the
                  system's void process.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-sm font-semibold text-slate-900">
                    {voidTarget.saleNumber}
                  </div>
                  <div className="mt-1 text-sm text-slate-700">
                    {getStudentDisplayName(voidTarget.student.fullName)}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {voidTarget.student.studentNumber}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="text-xs text-slate-500">Bill total</div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
                    Rs{' '}
                    {Number(voidTarget.grandTotal).toLocaleString('en-LK', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="mb-2 text-xs font-medium text-slate-500">
                  Items affected
                </div>

                <ul className="max-h-36 space-y-2 overflow-y-auto">
                  {voidTarget.items.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800">
                          {line.item.nameEn}
                        </div>
                        <div className="mt-0.5 font-mono text-slate-400">
                          {line.item.sku}
                        </div>
                      </div>

                      <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-1 font-semibold tabular-nums text-emerald-700">
                        +{line.quantity} units
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <label className="form-label">
                Reason for voiding <span className="text-red-500">*</span>
              </label>

              <textarea
                className="form-input"
                rows={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Enter the reason..."
                maxLength={500}
                autoFocus
              />

              <div className="mt-1 flex justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Saved for audit purposes.
                </p>
                <span className="text-xs tabular-nums text-slate-400">
                  {voidReason.length}/500
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

