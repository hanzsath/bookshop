import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { hasPermission } from '../lib/permissions';
import { useToast } from '../components/ui/Toast';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import type {
  OtherInvoiceDetail,
  OtherInvoiceVoidRequest,
  OtherInvoiceVoidResponse,
} from '../types/otherInvoice';
import { IconChevronRight, IconWarning } from '../components/icons';
import './OtherInvoicesPages.css';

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

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleString('en-LK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function errorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;

  const value = error as {
    message?: unknown;
    status?: unknown;
    body?: { error?: unknown; message?: unknown };
  };

  if (typeof value.body?.error === 'string') return value.body.error;
  if (typeof value.body?.message === 'string') return value.body.message;
  if (typeof value.message === 'string') return value.message;
  return fallback;
}

function statusBadge(status: string) {
  if (status === 'completed') return <Badge tone="success">Completed</Badge>;
  if (status === 'void') return <Badge tone="danger">Void</Badge>;
  return <Badge>{status || 'Unknown'}</Badge>;
}

function Detail({ label, value }: { label: string; value: string | null }) {
  if (!value?.trim()) return null;

  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-800">{value}</dd>
    </div>
  );
}

export default function OtherInvoiceDetailPage() {
  const { id } = useParams();
  return <OtherInvoiceDetailPageContent key={id ?? ''} id={id} />;
}

function OtherInvoiceDetailPageContent({ id }: { id?: string }) {
  const { user } = useAuth();
  const toast = useToast();

  const [invoice, setInvoice] = useState<OtherInvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setInvoice(null);
    setLoadError(null);
    setLoading(true);

    if (!id) {
      setLoadError('No invoice ID was provided.');
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    api.get<OtherInvoiceDetail>(`/other-invoices/${encodeURIComponent(id)}`)
      .then((result) => {
        if (!cancelled) setInvoice(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setLoadError(errorMessage(reason, 'Could not load this invoice.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, reloadVersion]);

  async function submitVoid() {
    if (!invoice || voiding) return;

    const reason = voidReason.trim();
    if (!reason) {
      setVoidError('Enter a reason before voiding this invoice.');
      return;
    }
    if (reason.length > 1000) {
      setVoidError('The reason cannot exceed 1,000 characters.');
      return;
    }

    const payload: OtherInvoiceVoidRequest = { reason };
    setVoidError(null);
    setVoiding(true);

    try {
      await api.post<OtherInvoiceVoidResponse>(
        `/other-invoices/${encodeURIComponent(invoice.id)}/void`,
        payload,
      );
      toast.success(`Invoice ${invoice.invoiceNumber} voided.`);
      setVoidOpen(false);
      setVoidReason('');
      setReloadVersion((version) => version + 1);
    } catch (reason: unknown) {
      const message = errorMessage(reason, 'Could not void this invoice.');
      const status = (reason as { status?: unknown } | null)?.status;

      if (status === 409) {
        setVoidOpen(false);
        setVoidReason('');
        setActionNotice(`${message} Invoice details have been refreshed.`);
        setReloadVersion((version) => version + 1);
      } else {
        setVoidError(message);
      }

      toast.error(message);
    } finally {
      setVoiding(false);
    }
  }

  if (loading) {
    return (
      <div className="other-invoice-detail-page mx-auto max-w-6xl space-y-5" aria-label="Loading invoice">
        <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
        <div className="card h-32 animate-pulse bg-slate-100" />
        <div className="card h-80 animate-pulse bg-slate-100" />
      </div>
    );
  }

  if (loadError || !invoice) {
    return (
      <div className="other-invoice-detail-page mx-auto max-w-4xl space-y-4">
        <Link to="/other-invoices" className="inline-flex items-center gap-2 text-sm text-brand-700 hover:underline">
          <IconChevronRight size={14} className="rotate-180" />
          Back to invoices
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-800" role="alert">
          <p className="font-semibold">Unable to load invoice</p>
          <p className="mt-1">{loadError || 'The requested invoice could not be found.'}</p>
          <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => setReloadVersion((version) => version + 1)}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const canVoid =
    invoice.status === 'completed' &&
    hasPermission(user, 'other-invoices:void');
  const totalQuantity = invoice.items.reduce((total, line) => total + line.quantity, 0);

  return (
    <div className="other-invoice-detail-page mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex min-w-0 items-center gap-2 text-sm text-slate-500" aria-label="Breadcrumb">
          <Link to="/other-invoices" className="hover:text-slate-900">Others Billing</Link>
          <IconChevronRight size={14} />
          <span className="truncate font-mono font-medium text-slate-800">{invoice.invoiceNumber}</span>
        </nav>
        <div className="flex flex-wrap gap-2">
          <Link to="/other-invoices" className="btn-secondary">Back to invoices</Link>
          {canVoid && (
            <Button type="button" variant="danger" onClick={() => {
              setVoidReason('');
              setVoidError(null);
              setVoidOpen(true);
            }}>
              <IconWarning size={16} />
              Void invoice
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Invoice details</h1>
        {statusBadge(invoice.status)}
      </div>

      {actionNotice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          {actionNotice}
        </div>
      )}

      {invoice.status === 'void' && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="status">
          <p className="font-semibold">This invoice is void.</p>
          <p className="mt-1">Reason: {invoice.voidReason || 'No reason recorded.'}</p>
          {invoice.voidedAt && <p className="mt-1">Voided {formatDateTime(invoice.voidedAt)}{invoice.voider?.displayName ? ` by ${invoice.voider.displayName}` : ''}</p>}
        </div>
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-col justify-between gap-5 border-b border-slate-100 px-5 py-6 sm:flex-row sm:items-center sm:px-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Invoice number</p>
            <h2 className="mt-2 break-all font-mono text-xl font-bold text-slate-900">{invoice.invoiceNumber}</h2>
            <p className="mt-2 text-sm text-slate-500">Invoice date: {formatDate(invoice.invoiceDate)}</p>
          </div>
          <div className="sm:min-w-56 sm:border-l sm:border-slate-100 sm:pl-7">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Grand total</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{money(invoice.grandTotal)}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2">
          <div className="px-5 py-6 sm:px-7">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">Customer information</h2>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Detail label="Customer or outlet" value={invoice.customerName} />
              <Detail label="Phone" value={invoice.customerPhone} />
              <div className="sm:col-span-2"><Detail label="Outlet address" value={invoice.outletAddress} /></div>
            </dl>
          </div>
          <div className="border-t border-slate-100 px-5 py-6 sm:border-l sm:border-t-0 sm:px-7">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">Invoice record</h2>
            <dl className="grid grid-cols-1 gap-4">
              <Detail label="Created by" value={invoice.creator?.displayName || 'System'} />
              <Detail label="Created at" value={formatDateTime(invoice.createdAt)} />
            </dl>
          </div>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">Items</h2>
          <p className="mt-1 text-sm text-slate-500">
            {invoice.items.length} {invoice.items.length === 1 ? 'line' : 'lines'} · {totalQuantity} units
          </p>
        </div>
        {invoice.items.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">No item lines are recorded for this invoice.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[640px]">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th>Item snapshot</th>
                  <th className="table-num">Unit price</th>
                  <th className="table-num">Quantity</th>
                  <th className="table-num">Line total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((line, index) => (
                  <tr key={line.id}>
                    <td className="text-slate-400">{String(index + 1).padStart(2, '0')}</td>
                    <td>
                      <p className="font-medium text-slate-900">{line.nameEnSnapshot}</p>
                      {line.nameSiSnapshot && <p className="sinhala mt-1 text-xs text-slate-600">{line.nameSiSnapshot}</p>}
                      <p className="mt-1 font-mono text-xs text-slate-500">SKU: {line.skuSnapshot}</p>
                    </td>
                    <td className="table-num whitespace-nowrap">{money(line.unitSellingPrice)}</td>
                    <td className="table-num">{line.quantity}</td>
                    <td className="table-num whitespace-nowrap font-semibold text-slate-900">{money(line.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card px-5 py-6 sm:px-7">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Payment summary</h2>
          <dl className="w-full space-y-3 sm:max-w-sm">
            <div className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-slate-500">Items subtotal</dt>
              <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">{money(invoice.subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-slate-500">Discount ({invoice.discountPercent}%)</dt>
              <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">- {money(invoice.discountAmount)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-slate-500">Packing charge</dt>
              <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">{money(invoice.packingCharge)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
              <dt className="font-semibold text-slate-900">Grand total</dt>
              <dd className="whitespace-nowrap text-xl font-bold tabular-nums text-slate-900">{money(invoice.grandTotal)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">Business information snapshot</h2>
          <p className="mt-1 text-sm text-slate-500">These are the details stored with this invoice.</p>
        </div>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-5 p-5 sm:grid-cols-2 sm:px-6">
          <Detail label="Business name" value={invoice.businessName} />
          <Detail label="Salesperson" value={invoice.businessSalesPersonName} />
          <Detail label="Address" value={invoice.businessAddress} />
          <Detail label="Business email" value={invoice.businessEmail} />
          <Detail label="Business phone" value={invoice.businessPhone} />
        </dl>
      </section>

      {[
        invoice.businessBankName,
        invoice.businessBankAccountHolderName,
        invoice.businessBankAccountNumber,
        invoice.businessBankBranch,
      ].some((value) => Boolean(value?.trim())) && (
        <section className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <h2 className="text-sm font-semibold text-slate-900">Bank information</h2>
            <p className="mt-1 text-sm text-slate-500">Bank details saved with this invoice.</p>
          </div>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-5 p-5 sm:grid-cols-2 sm:px-6">
            <Detail label="Bank name" value={invoice.businessBankName} />
            <Detail label="Account holder" value={invoice.businessBankAccountHolderName} />
            <Detail label="Account number" value={invoice.businessBankAccountNumber} />
            <Detail label="Branch" value={invoice.businessBankBranch} />
          </dl>
        </section>
      )}

      <Modal
        open={voidOpen}
        onClose={() => {
          if (!voiding) setVoidOpen(false);
        }}
        title={`Void ${invoice.invoiceNumber}`}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setVoidOpen(false)} disabled={voiding}>Cancel</Button>
            <Button type="button" variant="danger" onClick={() => void submitVoid()} disabled={voiding || !voidReason.trim() || voidReason.trim().length > 1000}>
              {voiding ? 'Voiding...' : 'Confirm void'}
            </Button>
          </>
        )}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <IconWarning size={18} className="mt-0.5 shrink-0" />
            <p>Voiding restores the quantities from this invoice and cannot be undone.</p>
          </div>
          {voidError && <p className="text-sm text-red-700" role="alert">{voidError}</p>}
          <div>
            <label htmlFor="other-invoice-void-reason" className="form-label">Reason <span className="text-red-600">*</span></label>
            <textarea
              id="other-invoice-void-reason"
              className="form-input min-h-24"
              rows={4}
              maxLength={1000}
              data-modal-autofocus
              value={voidReason}
              onChange={(event) => {
                setVoidReason(event.target.value);
                setVoidError(null);
              }}
              placeholder="Explain why this invoice is being voided"
              required
            />
            <p className="mt-1 text-right text-xs text-slate-500">{voidReason.trim().length}/1000</p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
