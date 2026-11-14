
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { getStudentDisplayName } from '../lib/student-name';
import {
  IconChevronRight,
  IconDownload,
} from '../components/icons';
import { useToast } from '../components/ui/Toast';

interface SaleDetail {
  id: string;
  saleNumber: string;
  status: string;
  canEdit: boolean;
  subtotal: string;
  packingCharge: string;
  grandTotal: string;
  createdAt: string;
  completedAt: string | null;
  student: {
    fullName: string;
    studentNumber: string;
    phone?: string;
    email?: string;
    address?: string;
    company: {
      name: string;
      code: string;
    };
  };
  items: {
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    item: {
      nameEn: string;
      nameSi: string;
      sku: string;
    };
  }[];
  creator?: {
    displayName: string;
  };
}

const lkr = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function money(value: string | number): string {
  const amount = Number(value);
  return `Rs. ${lkr.format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatus(status: string) {
  switch (status.toLowerCase()) {
    case 'completed':
      return {
        label: 'Completed',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'draft':
      return {
        label: 'Draft',
        className: 'border-amber-200 bg-amber-50 text-amber-700',
      };
    case 'void':
      return {
        label: 'Voided',
        className: 'border-red-200 bg-red-50 text-red-700',
      };
    default:
      return {
        label: status || 'Unknown',
        className: 'border-slate-200 bg-slate-50 text-slate-600',
      };
  }
}

async function downloadFile(
  url: string,
  fallbackName: string,
): Promise<void> {
  const response = await fetch(`/api${url}`, {
    credentials: 'include',
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Could not download the PDF.');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackName;

  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function Detail({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  if (!value?.trim()) return null;

  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-slate-800">
        {value}
      </dd>
    </div>
  );
}

export default function BillPage() {
  const { id } = useParams();
  const toast = useToast();

  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    setSale(null);
    setError(null);
    setLoading(true);

    if (!id) {
      setError('No bill ID was provided.');
      setLoading(false);
      return;
    }

    api
      .get<SaleDetail>(`/sales/${id}`)
      .then((result) => {
        if (!cancelled) setSale(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Could not load this bill.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleExport() {
    if (!sale || exporting) return;

    setExporting(true);

    try {
      await downloadFile(
        `/sales/${sale.id}/pdf`,
        `Invoice-${sale.saleNumber}.pdf`,
      );

      toast.success('Invoice PDF downloaded.');
    } catch (reason: unknown) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Could not export the invoice PDF.',
      );
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
        <div className="card h-28 animate-pulse bg-slate-100" />
        <div className="card h-96 animate-pulse bg-slate-100" />
      </div>
    );
  }

  if (error || !sale) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link
          to="/sales"
          className="inline-flex items-center gap-2 text-sm text-brand-600 hover:underline"
        >
          <IconChevronRight size={14} />
          Back to sales
        </Link>

        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p className="font-semibold">Unable to load bill</p>
          <p className="mt-1">
            {error || 'The requested bill could not be found.'}
          </p>
        </div>
      </div>
    );
  }

  const issueDate = sale.completedAt || sale.createdAt;
  const status = getStatus(sale.status);
  const isVoid = sale.status.toLowerCase() === 'void';
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Breadcrumb and actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex min-w-0 items-center gap-2 text-sm text-slate-500">
          <Link to="/sales" className="hover:text-slate-900">
            Sales
          </Link>
          <IconChevronRight size={14} />
          <span className="truncate font-mono font-medium text-slate-800">
            {sale.saleNumber}
          </span>
        </nav>

        <div className="flex flex-wrap gap-2">
          <Link to="/sales" className="btn-secondary">
            Back to sales
          </Link>

          {sale.canEdit && !isVoid && (
            <Link to={`/sales/${sale.id}/edit`} className="btn-secondary">
              Edit sale
            </Link>
          )}

          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="btn-primary"
          >
            <IconDownload size={16} />
            {exporting ? 'Exporting…' : 'Export PDF'}
          </button>
        </div>
      </div>

      {/* Page title */}
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Bill details
          </h1>

          <span
            className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${status.className}`}
          >
            {status.label}
          </span>
        </div>

        <p className="mt-1 text-sm text-slate-500">
          Review the sale information and download the invoice generated by
          your server.
        </p>
      </div>

      {isVoid && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <strong>Voided bill:</strong> This sale has been voided and should
          not be treated as a valid sale.
        </div>
      )}

      {/* Invoice overview */}
      <section className="card overflow-hidden">
        <div className="flex flex-col justify-between gap-5 border-b border-slate-100 px-5 py-6 sm:flex-row sm:items-center sm:px-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              Invoice number
            </p>
            <h2 className="mt-2 break-all font-mono text-xl font-bold text-slate-900">
              {sale.saleNumber}
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Issued {formatDate(issueDate)} at {formatTime(issueDate)}
            </p>
          </div>

          <div className="sm:min-w-56 sm:border-l sm:border-slate-100 sm:pl-7">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Invoice total
            </p>
            <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-slate-900">
              {money(sale.grandTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Including packing charge
            </p>
          </div>
        </div>

        {/* Student and company */}
        <div className="grid grid-cols-1 gap-0 sm:grid-cols-2">
          <div className="px-5 py-6 sm:px-7">
            <h3 className="mb-5 text-sm font-semibold text-slate-900">
              Student information
            </h3>

            <dl className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Detail label="Full name" value={getStudentDisplayName(sale.student.fullName)} />
              </div>
              <Detail
                label="Student number"
                value={sale.student.studentNumber}
              />
              <Detail label="Phone" value={sale.student.phone} />
              <div className="sm:col-span-2">
                <Detail label="Email" value={sale.student.email} />
              </div>
              <div className="sm:col-span-2">
                <Detail label="Address" value={sale.student.address} />
              </div>
            </dl>
          </div>

          <div className="border-t border-slate-100 px-5 py-6 sm:border-l sm:border-t-0 sm:px-7">
            <h3 className="mb-5 text-sm font-semibold text-slate-900">
              Company information
            </h3>

            <dl className="grid grid-cols-1 gap-y-5">
              <Detail
                label="Company name"
                value={sale.student.company.name}
              />
              <Detail
                label="Company code"
                value={sale.student.company.code}
              />
              <Detail
                label="Processed by"
                value={sale.creator?.displayName || 'System'}
              />
            </dl>
          </div>
        </div>
      </section>

      {/* Purchased items */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-semibold text-slate-900">Items purchased</h2>
            <p className="mt-1 text-sm text-slate-500">
              {sale.items.length}{' '}
              {sale.items.length === 1 ? 'item type' : 'item types'} ·{' '}
              {sale.items.reduce((sum, item) => sum + item.quantity, 0)} total
              units
            </p>
          </div>
        </div>

        {sale.items.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            No items are recorded for this bill.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[680px]">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th>Item</th>
                  <th className="table-num">Unit price</th>
                  <th className="table-num">Quantity</th>
                  <th className="table-num">Amount</th>
                </tr>
              </thead>

              <tbody>
                {sale.items.map((line, index) => (
                  <tr key={`${line.item.sku}-${index}`}>
                    <td className="text-slate-400">
                      {String(index + 1).padStart(2, '0')}
                    </td>

                    <td>
                      <div className="font-medium text-slate-900">
                        {line.item.nameEn}
                      </div>
                      {line.item.nameSi && (
                        <div className="sinhala mt-1 text-xs text-slate-500">
                          {line.item.nameSi}
                        </div>
                      )}
                      {line.item.sku && (
                        <div className="mt-1 font-mono text-xs text-slate-400">
                          SKU: {line.item.sku}
                        </div>
                      )}
                    </td>

                    <td className="table-num whitespace-nowrap">
                      {money(line.unitPrice)}
                    </td>

                    <td className="table-num">{line.quantity}</td>

                    <td className="table-num whitespace-nowrap font-semibold text-slate-900">
                      {money(line.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Totals */}
      <section className="card px-5 py-6 sm:px-7">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            <h2 className="font-semibold text-slate-900">
              Payment summary
            </h2>
          </div>

          <dl className="w-full space-y-3 sm:max-w-sm">
            <div className="flex items-center justify-between gap-6 text-sm">
              <dt className="text-slate-500">Items subtotal</dt>
              <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">
                {money(sale.subtotal)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-6 text-sm">
              <dt className="text-slate-500">Packing charge</dt>
              <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">
                {money(sale.packingCharge)}
              </dd>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between gap-6">
                <dt className="font-semibold text-slate-900">
                  Grand total
                </dt>
                <dd className="whitespace-nowrap text-xl font-bold tabular-nums text-slate-900">
                  {money(sale.grandTotal)}
                </dd>
              </div>
            </div>
          </dl>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 text-xs text-slate-400">
        <span>Invoice reference: {sale.saleNumber}</span>
        <span>Issued by {sale.creator?.displayName || 'System'}</span>
      </div>
    </div>
  );
}

