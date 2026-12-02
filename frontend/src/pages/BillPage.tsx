
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  IconChevronRight,
  IconDownload,
} from '../components/icons';
import { useToast } from '../components/ui/Toast';
import './BillPage.css';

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
    studentNumber: string;
    barcode: string | null;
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
  const { user } = useAuth();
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
      <div className="bill-page mx-auto max-w-6xl space-y-4" role="status" aria-label="Loading bill">
        <div className="h-20 animate-pulse rounded-xl bg-slate-200" />
        <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-72 animate-pulse rounded-xl bg-slate-100" />
        <span className="sr-only">Loading bill details</span>
      </div>
    );
  }

  if (error || !sale) {
    return (
      <div className="bill-page mx-auto max-w-4xl space-y-4">
        <Link
          to="/sales"
          className="inline-flex items-center gap-2 text-sm text-brand-600 hover:underline"
        >
          <IconChevronRight className="rotate-180" size={14} />
          Back to Sales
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
  const isVoid = sale.status.toLowerCase() === 'void';
  return (
    <div className="bill-page mx-auto max-w-6xl space-y-4 sm:space-y-5">
      <header className="bill-header card flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Invoice number
          </p>
          <h1 className="mt-0.5 break-all font-mono text-xl font-bold tracking-tight text-slate-900">
            {sale.saleNumber}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Issued {formatDate(issueDate)} at {formatTime(issueDate)}
          </p>
        </div>
        {isVoid && (
          <span className="bill-status bill-status-void rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
            Voided
          </span>
        )}
      </header>

      <section className="bill-parties card grid grid-cols-1 sm:grid-cols-2">
        <div className="px-4 py-3.5 sm:px-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Student Information
          </h2>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Detail label="Student number" value={sale.student.studentNumber} />
            <Detail label="Barcode number" value={sale.student.barcode} />
          </dl>
        </div>

        <div className="border-t border-slate-100 px-4 py-3.5 sm:border-l sm:border-t-0 sm:px-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Company Information
          </h2>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Detail label="Company name" value={sale.student.company.name} />
            <Detail label="Company code" value={sale.student.company.code} />
            <Detail label="Processed by" value={sale.creator?.displayName || 'System'} />
          </dl>
        </div>
      </section>

      <section className="bill-items card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="text-sm font-semibold text-slate-900">Purchased Items</h2>
        </div>

        {sale.items.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">
            No items are recorded for this invoice.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[620px]">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th>Item</th>
                  <th className="table-num">Unit Price</th>
                  <th className="table-num">Quantity</th>
                  <th className="table-num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {sale.items.map((line, index) => (
                  <tr key={`${line.item.sku}-${index}`}>
                    <td className="text-slate-400">{index + 1}</td>
                    <td>
                      <div className="font-medium text-slate-900">
                        {line.item.nameEn}
                      </div>
                      {line.item.nameSi?.trim() && (
                        <div className="sinhala mt-0.5 text-xs text-slate-500">
                          {line.item.nameSi}
                        </div>
                      )}
                      {line.item.sku?.trim() && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                          SKU: {line.item.sku}
                        </div>
                      )}
                    </td>
                    <td className="table-num whitespace-nowrap">{money(line.unitPrice)}</td>
                    <td className="table-num tabular-nums">{line.quantity.toLocaleString()}</td>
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

      <section className="bill-summary card ml-auto w-full max-w-md px-4 py-3.5 sm:px-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Bill Summary</h2>
        <dl className="space-y-2.5">
          <div className="flex items-center justify-between gap-4 text-sm">
            <dt className="text-slate-500">Items subtotal</dt>
            <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">
              {money(sale.subtotal)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <dt className="text-slate-500">Packing charge</dt>
            <dd className="whitespace-nowrap font-medium tabular-nums text-slate-800">
              {money(sale.packingCharge)}
            </dd>
          </div>
          <div className="bill-total-row flex items-center justify-between gap-4 border-t border-slate-200 pt-3">
            <dt className="font-semibold text-slate-900">Full Amount (Grand Total)</dt>
            <dd className="whitespace-nowrap text-xl font-bold tabular-nums text-slate-900">
              {money(sale.grandTotal)}
            </dd>
          </div>
        </dl>
      </section>

      <footer className="bill-actions no-print flex flex-wrap justify-end gap-2 pb-2">
        <Link to="/sales" className="btn-secondary btn-sm">
          Back to Sales
        </Link>
        {sale.canEdit && !isVoid && (
          <Link to={`/sales/${sale.id}/edit`} className="btn-secondary btn-sm">
            Edit Sale
          </Link>
        )}
        {user?.role !== 'viewer' && <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="btn-primary btn-sm"
        >
          <IconDownload size={15} />
          {exporting ? 'Exporting…' : 'Export PDF'}
        </button>}
      </footer>
    </div>
  );
}

