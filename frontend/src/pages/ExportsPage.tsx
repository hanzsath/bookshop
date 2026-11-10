import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import {
  IconCalendar,
  IconDownload,
  IconReceipt,
  IconCheck,
} from '../components/icons';
import '../styles/ExportsPage.css';

type DatePreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';

type ExportColumn =
  | 'saleNumber'
  | 'completedAt'
  | 'studentNumber'
  | 'studentName'
  | 'itemNameEn'
  | 'itemNameSi'
  | 'quantity'
  | 'unitPrice'
  | 'lineTotal'
  | 'packingCharge'
  | 'subtotal'
  | 'grandTotal';

interface PreviewItem {
  quantity: number;
  itemNameEn: string;
  itemNameSi: string;
  unitPrice?: number;
  lineTotal?: number;
}

interface PreviewSale {
  id: string;
  saleNumber: string;
  completedAt: string | null;
  student: {
    studentNumber: string;
    fullName: string;
  };
  items: PreviewItem[];
  packingCharge?: number;
  subtotal?: number;
  grandTotal?: number;
}

interface SalesPreview {
  company: {
    id: string;
    code: string;
    name: string;
  };
  from: string;
  to: string;
  canViewFinance: boolean;
  saleCount: number;
  itemCount: number;
  sales: PreviewSale[];
}

const COLUMN_OPTIONS: {
  key: ExportColumn;
  label: string;
  group: 'bill' | 'student' | 'item' | 'financial';
}[] = [
  { key: 'saleNumber', label: 'Sale number', group: 'bill' },
  { key: 'completedAt', label: 'Sale date', group: 'bill' },
  { key: 'studentNumber', label: 'Student number', group: 'student' },
  { key: 'studentName', label: 'Student name', group: 'student' },
  { key: 'itemNameEn', label: 'Item name (English)', group: 'item' },
  { key: 'itemNameSi', label: 'Item name (Sinhala)', group: 'item' },
  { key: 'quantity', label: 'Quantity', group: 'item' },
  { key: 'unitPrice', label: 'Unit price', group: 'financial' },
  { key: 'lineTotal', label: 'Item total', group: 'financial' },
  { key: 'packingCharge', label: 'Packing charge', group: 'financial' },
  { key: 'subtotal', label: 'Subtotal', group: 'financial' },
  { key: 'grandTotal', label: 'Grand total', group: 'financial' },
];

const DEFAULT_COLUMNS: ExportColumn[] = COLUMN_OPTIONS.map((column) => column.key);

function dateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function defaultFrom(): string {
  const date = new Date();
  return dateString(new Date(date.getFullYear(), date.getMonth(), 1));
}

function defaultTo(): string {
  return dateString(new Date());
}

function presetRange(preset: Exclude<DatePreset, 'custom'>): [string, string] {
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (preset === 'today') {
    return [dateString(end), dateString(end)];
  }

  if (preset === 'this_week') {
    const start = new Date(end);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return [dateString(start), dateString(end)];
  }

  if (preset === 'this_month') {
    return [
      dateString(new Date(end.getFullYear(), end.getMonth(), 1)),
      dateString(end),
    ];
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
      : date.toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
  };

  return `${format(from)} – ${format(to)}`;
}

function formatDate(value: string | null): string {
  if (!value) return '—';

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
}

function money(value: number | undefined): string {
  if (value === undefined || value === null) return '—';

  return `Rs ${value.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function downloadExcel(
  companyId: string,
  from: string,
  to: string,
  columns: ExportColumn[]
): Promise<void> {
  const response = await fetch('/api/exports/company-sales/download', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ companyId, from, to, columns }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Excel download failed');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] || `company-sales-${from}-to-${to}.xlsx`;

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export default function ExportsPage() {
  const { user } = useAuth();
  const { active, loading: companyLoading } = useCompany();
  const toast = useToast();

  const canCreateExport =
    user?.role === 'superadmin' || user?.role === 'admin';

  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');
  const [columns, setColumns] = useState<ExportColumn[]>(DEFAULT_COLUMNS);
  const [preview, setPreview] = useState<SalesPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const invalidRange = !from || !to || from > to;

  useEffect(() => {
    setPreview(null);
  }, [active?.id]);

  const canViewFinance =
    user?.role === 'superadmin' || user?.role === 'admin';

  const visibleColumns = COLUMN_OPTIONS.filter(
    (column) => column.group !== 'financial' || canViewFinance
  );

  function applyPreset(preset: Exclude<DatePreset, 'custom'>) {
    const [nextFrom, nextTo] = presetRange(preset);
    setDatePreset(preset);
    setFrom(nextFrom);
    setTo(nextTo);
    setPreview(null);
  }

  function changeFrom(value: string) {
    setDatePreset('custom');
    setFrom(value);
    setPreview(null);
  }

  function changeTo(value: string) {
    setDatePreset('custom');
    setTo(value);
    setPreview(null);
  }

  function toggleColumn(column: ExportColumn) {
    setColumns((current) =>
      current.includes(column)
        ? current.filter((item) => item !== column)
        : [...current, column]
    );
  }

  function selectAllColumns() {
    setColumns(visibleColumns.map((column) => column.key));
  }

  function clearColumns() {
    setColumns([]);
  }

  async function loadPreview() {
    if (!active || invalidRange) return;

    setPreviewLoading(true);
    setPreview(null);

    try {
      const result = await api.get<SalesPreview>(
        `/exports/company-sales/preview?companyId=${encodeURIComponent(active.id)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );

      setPreview(result);

      if (result.sales.length === 0) {
        toast.toast('info', 'No completed sales found for this period.');
      }
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to load sales preview'
      );
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleDownload() {
    if (!active || !preview || columns.length === 0) return;

    setDownloading(true);

    try {
      await downloadExcel(active.id, from, to, columns);
      toast.success('Company sales Excel file downloaded.');
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Excel download failed'
      );
    } finally {
      setDownloading(false);
    }
  }

  if (!canCreateExport) {
    return (
      <div className="exports-page">
        <PageHeader
          title="Exports"
          subtitle="Create customised company sales spreadsheets."
        />
        <section className="exports-card exports-access-denied">
          <EmptyState
            icon={<IconDownload size={30} />}
            title="Administrator access required"
            description="Only administrators and superadmins can create exports."
          />
        </section>
      </div>
    );
  }

  return (
    <div className="exports-page space-y-5">
      <PageHeader
        title="Exports"
        subtitle="Create a customised Excel file from completed company sales."
      />

      <section className="exports-company-strip">
        <div className="exports-company-icon">
          <IconReceipt size={19} />
        </div>
        <div className="exports-company-details">
          <span>Selected company</span>
          <strong>
            {companyLoading
              ? 'Loading companies…'
              : active
                ? active.name
                : 'No company selected'}
          </strong>
          {active && <small>{active.code}</small>}
        </div>
        <span className="exports-company-hint">
          Change the company using the header selector
        </span>
      </section>

      {!companyLoading && !active && (
        <section className="exports-card">
          <EmptyState
            icon={<IconReceipt size={28} />}
            title="Select a company"
            description="Choose an active company from the header selector before creating an export."
          />
        </section>
      )}

      <section className="exports-card" aria-labelledby="exports-period-title">
        <div className="exports-section-heading">
          <div>
            <h2 id="exports-period-title">1. Choose the reporting period</h2>
            <p>Select the completed-sale date range to include.</p>
          </div>
          <div className="exports-period-summary">
            <IconCalendar size={16} />
            {formatRange(from, to)}
          </div>
        </div>

        <div className="exports-date-controls">
          <div className="exports-presets" aria-label="Quick date range">
            {[
              { value: 'today', label: 'Today' },
              { value: 'this_week', label: 'This week' },
              { value: 'this_month', label: 'This month' },
              { value: 'last_month', label: 'Last month' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={datePreset === option.value}
                className={`exports-preset ${datePreset === option.value ? 'is-active' : ''}`}
                onClick={() =>
                  applyPreset(option.value as Exclude<DatePreset, 'custom'>)
                }
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={datePreset === 'custom'}
              className={`exports-preset ${datePreset === 'custom' ? 'is-active' : ''}`}
              onClick={() => setDatePreset('custom')}
            >
              Custom
            </button>
          </div>

          <div className="exports-date-inputs">
            <label>
              <span>From</span>
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => changeFrom(event.target.value)}
              />
            </label>
            <span className="exports-date-separator">to</span>
            <label>
              <span>To</span>
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => changeTo(event.target.value)}
              />
            </label>
          </div>
        </div>

        {invalidRange && (
          <p className="exports-inline-error" role="alert">
            Choose a valid date range. The end date must be on or after the start date.
          </p>
        )}
      </section>

      <section className="exports-card" aria-labelledby="exports-columns-title">
        <div className="exports-section-heading">
          <div>
            <h2 id="exports-columns-title">2. Choose Excel columns</h2>
            <p>Choose which information should appear in the spreadsheet.</p>
          </div>
          <div className="exports-column-actions">
            <button type="button" onClick={selectAllColumns}>Select all</button>
            <button type="button" onClick={clearColumns}>Clear</button>
          </div>
        </div>

        <div className="exports-column-groups">
          {(['bill', 'student', 'item', 'financial'] as const).map((group) => {
            const options = visibleColumns.filter(
              (column) => column.group === group
            );

            if (options.length === 0) return null;

            const labels = {
              bill: 'Bill details',
              student: 'Student details',
              item: 'Item details',
              financial: 'Financial details',
            };

            return (
              <div className="exports-column-group" key={group}>
                <h3>{labels[group]}</h3>
                <div className="exports-column-options">
                  {options.map((option) => {
                    const checked = columns.includes(option.key);

                    return (
                      <label
                        className={`exports-column-option ${checked ? 'is-selected' : ''}`}
                        key={option.key}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleColumn(option.key)}
                        />
                        <span className="exports-checkbox-mark">
                          {checked && <IconCheck size={13} />}
                        </span>
                        <span>{option.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {columns.length === 0 && (
          <p className="exports-inline-error" role="alert">
            Select at least one column to create the Excel file.
          </p>
        )}
      </section>

      <section className="exports-preview-actions">
        <div>
          <h2>3. Preview the sales</h2>
          <p>Review the bills and item lines before downloading.</p>
        </div>
        <button
          type="button"
          className="exports-primary-button"
          disabled={!active || invalidRange || previewLoading || companyLoading}
          onClick={loadPreview}
        >
          {previewLoading ? 'Loading preview…' : 'Preview sales'}
        </button>
      </section>

      {preview && (
        <section className="exports-preview-section">
          <div className="exports-preview-summary">
            <div>
              <span>Company</span>
              <strong>{preview.company.name}</strong>
            </div>
            <div>
              <span>Completed bills</span>
              <strong>{preview.saleCount.toLocaleString()}</strong>
            </div>
            <div>
              <span>Item lines</span>
              <strong>{preview.itemCount.toLocaleString()}</strong>
            </div>
            <div>
              <span>Period</span>
              <strong>{formatRange(preview.from, preview.to)}</strong>
            </div>
          </div>

          {preview.sales.length === 0 ? (
            <section className="exports-card">
              <EmptyState
                icon={<IconReceipt size={30} />}
                title="No completed sales found"
                description="There are no completed bills for this company during the selected period."
              />
            </section>
          ) : (
            <>
              <div className="exports-bill-list">
                {preview.sales.map((sale) => (
                  <article className="exports-bill-card" key={sale.id}>
                    <header className="exports-bill-header">
                      <div>
                        <span className="exports-bill-label">Bill</span>
                        <h3>{sale.saleNumber}</h3>
                        <p>{formatDate(sale.completedAt)}</p>
                      </div>
                      <div className="exports-student">
                        <strong>{sale.student.fullName}</strong>
                        <span>{sale.student.studentNumber}</span>
                      </div>
                    </header>

                    <div className="exports-item-table-wrap">
                      <table className="exports-item-table">
                        <thead>
                          <tr>
                            <th>Item (English)</th>
                            <th>Item (Sinhala)</th>
                            <th className="is-number">Quantity</th>
                            {preview.canViewFinance && (
                              <>
                                <th className="is-number">Unit price</th>
                                <th className="is-number">Item total</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {sale.items.map((item, index) => (
                            <tr key={`${sale.id}-${index}`}>
                              <td>{item.itemNameEn}</td>
                              <td>{item.itemNameSi || '—'}</td>
                              <td className="is-number">{item.quantity}</td>
                              {preview.canViewFinance && (
                                <>
                                  <td className="is-number">{money(item.unitPrice)}</td>
                                  <td className="is-number">{money(item.lineTotal)}</td>
                                </>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {preview.canViewFinance && (
                      <footer className="exports-bill-totals">
                        <div>
                          <span>Packing charge</span>
                          <strong>{money(sale.packingCharge)}</strong>
                        </div>
                        <div>
                          <span>Subtotal</span>
                          <strong>{money(sale.subtotal)}</strong>
                        </div>
                        <div className="is-grand-total">
                          <span>Grand total</span>
                          <strong>{money(sale.grandTotal)}</strong>
                        </div>
                      </footer>
                    )}
                  </article>
                ))}
              </div>

              <div className="exports-download-panel">
                <div>
                  <strong>Ready to export?</strong>
                  <p>
                    {columns.length} selected columns · {preview.saleCount} bills · {preview.itemCount} item lines
                  </p>
                </div>
                <button
                  type="button"
                  className="exports-primary-button"
                  disabled={downloading || columns.length === 0}
                  onClick={handleDownload}
                >
                  <IconDownload size={17} />
                  {downloading ? 'Preparing Excel…' : 'Download Excel'}
                </button>
              </div>
            </>
          )}

          <p className="exports-catalogue-note">
            Item names are taken from the current item catalogue. If an item name
            has changed since a sale was made, the preview and export will show
            the current name.
          </p>
        </section>
      )}
    </div>
  );
}
