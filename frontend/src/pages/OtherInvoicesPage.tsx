import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { hasPermission } from '../lib/permissions';
import { useToast } from '../components/ui/Toast';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import PageHeader from '../components/ui/PageHeader';
import { IconChevronRight, IconPlus, IconPrint, IconSearch, IconTrash } from '../components/icons';
import type {
  OtherInvoiceListItem,
  OtherInvoiceListResponse,
} from '../types/otherInvoice';

const PAGE_SIZE_OPTIONS = [20, 50, 100];
const DEFAULT_PAGE_SIZE = 50;
type InvoiceTemplate = 'classic' | 'compact';

const currency = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function money(value: string): string {
  const amount = Number(value);
  return `Rs. ${currency.format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function errorMessage(
  error: unknown,
  fallback = 'Could not load Others invoices. Please try again.',
): string {
  if (!error || typeof error !== 'object') {
    return fallback;
  }

  const value = error as {
    message?: unknown;
    body?: { error?: unknown; message?: unknown };
  };

  if (typeof value.body?.error === 'string') return value.body.error;
  if (typeof value.body?.message === 'string') return value.body.message;
  if (typeof value.message === 'string') return value.message;
  return fallback;
}

function statusBadge(status: string) {
  if (status === 'completed') {
    return <Badge tone="success">Completed</Badge>;
  }

  if (status === 'void') {
    return <Badge tone="danger">Void</Badge>;
  }

  return <Badge>{status || 'Unknown'}</Badge>;
}

export default function OtherInvoicesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canCreate = hasPermission(user, 'other-invoices:create');
  const canVoid = hasPermission(user, 'other-invoices:void');

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'completed' | 'void'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [reloadKey, setReloadKey] = useState(0);
  const [invoices, setInvoices] = useState<OtherInvoiceListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<OtherInvoiceListItem | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [printTarget, setPrintTarget] = useState<OtherInvoiceListItem | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<InvoiceTemplate>('classic');
  const [exportingInvoiceId, setExportingInvoiceId] = useState<string | null>(null);

  const invalidDateRange = Boolean(from && to && from > to);

  useEffect(() => {
    let cancelled = false;

    if (invalidDateRange) {
      setInvoices([]);
      setTotal(0);
      setLoading(false);
      setError(null);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({
        status,
        limit: String(pageSize),
        offset: String(offset),
      });
      const trimmedQuery = query.trim();

      if (trimmedQuery) params.set('q', trimmedQuery);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      try {
        const response = await api.get<OtherInvoiceListResponse>(
          `/other-invoices?${params.toString()}`,
        );

        if (!cancelled) {
          const lastOffset = response.total === 0
            ? 0
            : Math.floor((response.total - 1) / pageSize) * pageSize;
          if (offset > 0 && offset > lastOffset) {
            setOffset(lastOffset);
            return;
          }
          setInvoices(response.items);
          setTotal(response.total);
        }
      } catch (reason: unknown) {
        if (!cancelled) {
          setInvoices([]);
          setTotal(0);
          setError(errorMessage(reason));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, status, from, to, offset, pageSize, invalidDateRange, reloadKey]);

  const firstResult = total === 0 ? 0 : offset + 1;
  const lastResult = Math.min(offset + invoices.length, total);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;
  const canGoBack = currentPage > 1;
  const canGoForward = currentPage < totalPages;

  function resetFilters() {
    setQuery('');
    setStatus('all');
    setFrom('');
    setTo('');
    setOffset(0);
  }

  async function submitVoid() {
    if (!voidTarget || voiding) return;
    const reason = voidReason.trim();
    if (!reason) {
      setVoidError('Enter a reason before deleting this invoice.');
      return;
    }

    setVoiding(true);
    setVoidError(null);
    try {
      await api.post(`/other-invoices/${encodeURIComponent(voidTarget.id)}/void`, { reason });
      toast.success(`Invoice ${voidTarget.invoiceNumber} voided.`);
      setVoidTarget(null);
      setVoidReason('');
      setReloadKey((value) => value + 1);
    } catch (reason: unknown) {
      const message = errorMessage(reason);
      setVoidError(message);
      toast.error(message);
    } finally {
      setVoiding(false);
    }
  }

  async function exportInvoice() {
    if (!printTarget || exportingInvoiceId) return;
    setExportingInvoiceId(printTarget.id);

    try {
      const response = await fetch(
        `/api/other-invoices/${encodeURIComponent(printTarget.id)}/pdf?template=${selectedTemplate}`,
        { credentials: 'include' },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Could not export the invoice PDF.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1]
        || `${printTarget.invoiceNumber}_${selectedTemplate}.pdf`;
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      toast.success(`Invoice ${printTarget.invoiceNumber} exported.`);
      setPrintTarget(null);
    } catch (reason: unknown) {
      const message = errorMessage(reason, 'Could not export the invoice PDF.');
      toast.error(message);
    } finally {
      setExportingInvoiceId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Others Billing"
        subtitle="Search and review invoices for other customers and outlets."
        actions={canCreate ? (
          <Link to="/other-invoices/new" className="btn-primary">
            <IconPlus size={16} />
            New invoice
          </Link>
        ) : undefined}
      />

      <section className="card p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Input
            id="other-invoice-search"
            label="Search invoices"
            type="search"
            value={query}
            maxLength={100}
            onChange={(event) => {
              setQuery(event.target.value);
              setOffset(0);
            }}
            placeholder="Invoice number, customer or phone"
            className="pl-3"
          />

          <div>
            <label className="form-label" htmlFor="other-invoice-status">
              Status
            </label>
            <select
              id="other-invoice-status"
              className="form-input"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as typeof status);
                setOffset(0);
              }}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="void">Void</option>
            </select>
          </div>

          <Input
            id="other-invoice-from-date"
            label="From date"
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setOffset(0);
            }}
          />

          <Input
            id="other-invoice-to-date"
            label="To date"
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setOffset(0);
            }}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-sm text-slate-500">
            {loading ? 'Loading invoices...' : `${total} ${total === 1 ? 'invoice' : 'invoices'}`}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetFilters}
            disabled={!query && status === 'all' && !from && !to}
          >
            Clear filters
          </Button>
        </div>

        {invalidDateRange && (
          <p className="mt-3 text-sm text-red-700" role="alert">
            The from date must be on or before the to date.
          </p>
        )}
      </section>

      {error && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          <span>{error}</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setReloadKey((current) => current + 1)}
          >
            Retry
          </Button>
        </div>
      )}

      <section className="card overflow-hidden" aria-busy={loading}>
        {loading ? (
          <div className="space-y-4 p-5" aria-label="Loading invoices">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex animate-pulse items-center gap-4">
                <div className="h-4 w-36 rounded bg-slate-100" />
                <div className="h-4 flex-1 rounded bg-slate-100" />
                <div className="h-4 w-24 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : error ? null : invoices.length === 0 ? (
          <EmptyState
            icon={<IconSearch size={28} />}
            title="No invoices found"
            description="Try another search or clear the selected filters."
            action={canCreate ? (
              <Link to="/other-invoices/new" className="btn-secondary btn-sm">
                <IconPlus size={14} />
                Create invoice
              </Link>
            ) : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="table-base min-w-[980px]">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th className="table-num">Total</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>
                        <Link
                          to={`/other-invoices/${invoice.id}`}
                          className="font-mono text-sm font-semibold text-brand-700 hover:underline"
                        >
                          {invoice.invoiceNumber}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap">{formatDate(invoice.invoiceDate)}</td>
                      <td>
                        <div className="font-medium text-slate-800">
                          {invoice.customerName || 'Walk-in customer'}
                        </div>
                        {invoice.customerPhone && (
                          <div className="mt-1 text-xs text-slate-500">
                            {invoice.customerPhone}
                          </div>
                        )}
                      </td>
                      <td className="table-num whitespace-nowrap font-semibold">
                        {money(invoice.grandTotal)}
                      </td>
                      <td>{statusBadge(invoice.status)}</td>
                      <td>
                        <div className="flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
                          <Link
                            to={`/other-invoices/${invoice.id}`}
                            aria-label={`View invoice ${invoice.invoiceNumber}`}
                            title="View invoice details"
                            className="inline-grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <IconChevronRight size={17} />
                          </Link>
                          {canCreate && invoice.status === 'completed' && (
                            <Link
                              to={`/other-invoices/${invoice.id}/edit`}
                              className="btn-secondary btn-sm"
                              aria-label={`Edit invoice ${invoice.invoiceNumber}`}
                            >
                              Edit
                            </Link>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSelectedTemplate('classic');
                              setPrintTarget(invoice);
                            }}
                            aria-label={`Export invoice ${invoice.invoiceNumber}`}
                          >
                            <IconPrint size={14} />
                            Print
                          </Button>
                          {canVoid && invoice.status === 'completed' && (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              onClick={() => {
                                setVoidTarget(invoice);
                                setVoidReason('');
                                setVoidError(null);
                              }}
                              aria-label={`Delete invoice ${invoice.invoiceNumber}`}
                              title="Delete by voiding the invoice and returning its stock"
                            >
                              <IconTrash size={14} />
                              Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {invoices.map((invoice) => (
                <article key={invoice.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/other-invoices/${invoice.id}`}
                        className="break-all font-mono text-sm font-semibold text-brand-700"
                      >
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="mt-1 truncate text-sm font-medium text-slate-800">
                        {invoice.customerName || 'Walk-in customer'}
                      </p>
                      {invoice.customerPhone && (
                        <p className="mt-1 text-xs text-slate-500">
                          {invoice.customerPhone}
                        </p>
                      )}
                    </div>
                    {statusBadge(invoice.status)}
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <time className="text-xs text-slate-500" dateTime={invoice.invoiceDate}>
                      {formatDate(invoice.invoiceDate)}
                    </time>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {money(invoice.grandTotal)}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <Link to={`/other-invoices/${invoice.id}`} className="btn-secondary btn-sm">
                      View
                    </Link>
                    {canCreate && invoice.status === 'completed' && (
                      <Link
                        to={`/other-invoices/${invoice.id}/edit`}
                        className="btn-secondary btn-sm"
                      >
                        Edit
                      </Link>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSelectedTemplate('classic');
                        setPrintTarget(invoice);
                      }}
                    >
                      <IconPrint size={14} />
                      Print
                    </Button>
                    {canVoid && invoice.status === 'completed' && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setVoidTarget(invoice);
                          setVoidReason('');
                          setVoidError(null);
                        }}
                      >
                        <IconTrash size={14} />
                        Delete
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {!loading && !error && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            <p className="text-xs text-slate-500">
              Showing {firstResult}–{lastResult} of {total} records
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="other-invoices-page-size" className="text-xs text-slate-500">
                Per page
              </label>
              <select
                id="other-invoices-page-size"
                className="form-input h-9 w-[84px] py-1 text-xs"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setOffset(0);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                disabled={loading || !canGoBack}
              >
                Previous
              </Button>
              <span className="min-w-[88px] text-center text-xs text-slate-600">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setOffset((current) => current + pageSize)}
                disabled={loading || !canGoForward}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(printTarget)}
        onClose={() => {
          if (!exportingInvoiceId) setPrintTarget(null);
        }}
        title="Choose an invoice template"
        description={printTarget
          ? `Select a sample layout for ${printTarget.invoiceNumber}.`
          : undefined}
        size="lg"
        closeDisabled={Boolean(exportingInvoiceId)}
        footer={(
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPrintTarget(null)}
              disabled={Boolean(exportingInvoiceId)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void exportInvoice()}
              disabled={!printTarget || Boolean(exportingInvoiceId)}
            >
              <IconPrint size={15} />
              {exportingInvoiceId ? 'Exporting...' : 'Export PDF'}
            </Button>
          </>
        )}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {([
            {
              id: 'classic' as const,
              title: 'Classic',
              description: 'Roomy A4 layout with a clear item table and totals.',
            },
            {
              id: 'compact' as const,
              title: 'Compact',
              description: 'Space-saving A5 layout for quick counter invoices.',
            },
          ]).map((template) => (
            <button
              key={template.id}
              type="button"
              aria-pressed={selectedTemplate === template.id}
              onClick={() => setSelectedTemplate(template.id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                selectedTemplate === template.id
                  ? 'border-brand-400 bg-brand-50/50 ring-2 ring-brand-100'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 bg-white p-3">
                <div className="border-b border-slate-200 pb-2">
                  <div className={`h-2 rounded bg-brand-700 ${template.id === 'classic' ? 'w-2/3' : 'w-1/2'}`} />
                  <div className="mt-1.5 h-1 w-1/3 rounded bg-slate-200" />
                </div>
                <div className="mt-3 flex justify-between gap-3">
                  <div className="w-1/2 space-y-1.5">
                    <div className="h-1 w-1/3 rounded bg-slate-300" />
                    <div className="h-1 w-full rounded bg-slate-100" />
                    <div className="h-1 w-4/5 rounded bg-slate-100" />
                  </div>
                  <div className="w-1/3 space-y-1.5">
                    <div className="h-1 w-full rounded bg-slate-200" />
                    <div className="h-1 w-full rounded bg-slate-200" />
                  </div>
                </div>
                <div className="mt-3 space-y-1">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex items-center justify-between border-t border-slate-100 py-1">
                      <div className="h-1 w-1/3 rounded bg-slate-200" />
                      <div className="h-1 w-1/4 rounded bg-slate-200" />
                    </div>
                  ))}
                </div>
                <div className="ml-auto mt-2 h-1.5 w-1/3 rounded bg-brand-200" />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{template.title}</span>
                {selectedTemplate === template.id && (
                  <Badge tone="brand">Selected</Badge>
                )}
              </div>
              <p className="mt-1 text-xs leading-5 text-slate-500">{template.description}</p>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">
          These are initial sample templates. Existing invoice values and business details are used in the exported PDF.
        </p>
      </Modal>

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => {
          if (!voiding) setVoidTarget(null);
        }}
        title={voidTarget ? `Delete ${voidTarget.invoiceNumber}?` : 'Delete invoice'}
        description="This is an audited void operation: the invoice record is kept and its stock is returned."
        closeDisabled={voiding}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setVoidTarget(null)} disabled={voiding}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void submitVoid()}
              disabled={voiding || !voidReason.trim()}
            >
              {voiding ? 'Deleting...' : 'Delete invoice'}
            </Button>
          </>
        )}
      >
        <div className="space-y-3">
          {voidError && <p className="text-sm text-red-700" role="alert">{voidError}</p>}
          <label htmlFor="other-invoice-delete-reason" className="form-label">
            Reason <span className="text-red-600">*</span>
          </label>
          <textarea
            id="other-invoice-delete-reason"
            className="form-input min-h-24"
            rows={4}
            maxLength={1000}
            value={voidReason}
            onChange={(event) => {
              setVoidReason(event.target.value);
              setVoidError(null);
            }}
            placeholder="Explain why this invoice should be voided"
            required
          />
          <p className="text-right text-xs text-slate-500">{voidReason.trim().length}/1000</p>
        </div>
      </Modal>
    </div>
  );
}