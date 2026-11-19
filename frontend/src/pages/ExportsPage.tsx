import { hasPermission } from '../lib/permissions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import {
  IconCalendar,
  IconCheck,
  IconDownload,
  IconReceipt,
  IconSearch,
  IconX,
} from '../components/icons';
import '../styles/ExportsPage.css';

type DatePreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';
type ExportFormat = 'detailed' | 'studentMatrix';
type ExportColumn =
  | 'saleNumber'
  | 'completedAt'
  | 'studentNumber'
  | 'studentBarcode'
  | 'sku'
  | 'itemNameEn'
  | 'itemNameSi'
  | 'quantity'
  | 'unitPrice'
  | 'lineTotal'
  | 'packingCharge'
  | 'subtotal'
  | 'grandTotal';
type ColumnGroup = 'bill' | 'student' | 'item' | 'financial';

interface ExportItem {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
}

interface ExportOptions {
  company: {
    id: string;
    code: string;
    name: string;
  };
  canViewFinance: boolean;
  items: ExportItem[];
}

type PreviewRow = {
  id: string;
} & Partial<Record<ExportColumn, string | number | null>>;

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
  selectedItemCount: number;
  offset: number;
  limit: number;
  rows: PreviewRow[];
  hasMore: boolean;
}

interface StudentMatrixPreview {
  company: { id: string; code: string; name: string };
  from: string;
  to: string;
  saleCount: number;
  itemCount: number;
  items: Array<{ id: string; label: string }>;
  rows: Array<{
    id: string;
    studentNumber: string;
    studentBarcode: string | null;
    quantities: Record<string, number>;
    totalPrice: number;
    saleNumber: string;
    saleDate: string | null;
  }>;
  offset: number;
  limit: number;
  hasMore: boolean;
}

const COLUMN_OPTIONS: {
  key: ExportColumn;
  label: string;
  group: ColumnGroup;
}[] = [
  { key: 'saleNumber', label: 'Sale number', group: 'bill' },
  { key: 'completedAt', label: 'Sale date', group: 'bill' },
  { key: 'studentNumber', label: 'Student number', group: 'student' },
  { key: 'studentBarcode', label: 'Student barcode number', group: 'student' },
  { key: 'sku', label: 'SKU', group: 'item' },
  { key: 'itemNameEn', label: 'Item name (English)', group: 'item' },
  { key: 'itemNameSi', label: 'Item name (Sinhala)', group: 'item' },
  { key: 'quantity', label: 'Quantity', group: 'item' },
  { key: 'unitPrice', label: 'Unit price', group: 'financial' },
  { key: 'lineTotal', label: 'Item total', group: 'financial' },
  { key: 'packingCharge', label: 'Packing charge', group: 'financial' },
  { key: 'subtotal', label: 'Subtotal', group: 'financial' },
  { key: 'grandTotal', label: 'Grand total', group: 'financial' },
];

const COLUMN_GROUPS: { key: ColumnGroup; label: string }[] = [
  { key: 'bill', label: 'Bill details' },
  { key: 'student', label: 'Student identifiers' },
  { key: 'item', label: 'Item details' },
  { key: 'financial', label: 'Financial details' },
];

const DEFAULT_COLUMNS: ExportColumn[] = [
  'saleNumber',
  'completedAt',
  'studentNumber',
  'studentBarcode',
  'sku',
  'itemNameEn',
  'itemNameSi',
  'quantity',
];

const FINANCIAL_COLUMNS: ExportColumn[] = [
  'unitPrice',
  'lineTotal',
  'packingCharge',
  'subtotal',
  'grandTotal',
];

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

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function formatRange(from: string, to: string): string {
  const format = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime())
      ? value || '—'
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

function money(value: number): string {
  return `Rs. ${value.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPreviewCell(column: ExportColumn, value: PreviewRow[ExportColumn]) {
  if (value === null || value === undefined || value === '') return '—';
  if (column === 'completedAt') return formatDate(String(value));
  if (FINANCIAL_COLUMNS.includes(column) && typeof value === 'number') {
    return money(value);
  }
  return String(value);
}

async function downloadExcel(payload: {
  companyId: string;
  from: string;
  to: string;
  selectedItemIds: string[];
  columns: ExportColumn[];
}, format: ExportFormat = 'detailed'): Promise<void> {
  const response = await fetch(
    format === 'studentMatrix'
      ? '/api/exports/company-sales/student-matrix/download'
      : '/api/exports/company-sales/download', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(format === 'studentMatrix'
        ? {
            companyId: payload.companyId,
            from: payload.from,
            to: payload.to,
            selectedItemIds: payload.selectedItemIds,
          }
        : payload),
    },
  );

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Excel download failed');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] || `${format === 'studentMatrix' ? 'student-item-matrix' : 'company-sales'}-${payload.from}-to-${payload.to}.xlsx`;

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
  const canCreateExport = hasPermission(user, 'exports:create');

  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('detailed');
  const [items, setItems] = useState<ExportItem[]>([]);
  const [itemQuery, setItemQuery] = useState('');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [columns, setColumns] = useState<ExportColumn[]>(DEFAULT_COLUMNS);
  const [canViewFinance, setCanViewFinance] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState(false);
  const [optionsRefresh, setOptionsRefresh] = useState(0);
  const [optionsCompanyId, setOptionsCompanyId] = useState('');
  const [preview, setPreview] = useState<SalesPreview | null>(null);
  const [matrixPreview, setMatrixPreview] = useState<StudentMatrixPreview | null>(null);
  const [previewCriteriaKey, setPreviewCriteriaKey] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const previewRequestLock = useRef(false);
  const downloadLock = useRef(false);

  const invalidRange =
    !isValidDate(from) || !isValidDate(to) || from > to;
  const visibleColumns = useMemo(
    () => COLUMN_OPTIONS.filter(
      (column) => column.group !== 'financial' || canViewFinance,
    ),
    [canViewFinance],
  );
  const filteredItems = useMemo(() => {
    const query = itemQuery.trim().toLocaleLowerCase();
    if (!query) return items;
    return items.filter((item) =>
      [item.sku, item.nameEn, item.nameSi]
        .some((value) => value.toLocaleLowerCase().includes(query)),
    );
  }, [items, itemQuery]);
  const selectedItems = useMemo(() => {
    const selected = new Set(selectedItemIds);
    return items.filter((item) => selected.has(item.id));
  }, [items, selectedItemIds]);
  const criteriaKey = JSON.stringify({
    companyId: active?.id ?? '',
    from,
    to,
    format: exportFormat,
    selectedItemIds: [...selectedItemIds].sort(),
    columns: [...columns].sort(),
  });
  const criteriaKeyRef = useRef(criteriaKey);
  criteriaKeyRef.current = criteriaKey;
  const selectedColumns = visibleColumns.filter(
    (column) => columns.includes(column.key),
  );
  const optionsReady = Boolean(
    active &&
    optionsCompanyId === active.id &&
    !optionsLoading &&
    !optionsError,
  );

  useEffect(() => {
    let cancelled = false;
    setItems([]);
    setSelectedItemIds([]);
    setItemQuery('');
    setPreview(null);
    setPreviewCriteriaKey('');
    setCanViewFinance(false);
    setOptionsCompanyId('');
    setOptionsError(false);

    if (companyLoading || !active) {
      setOptionsLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setOptionsLoading(true);
    void api.get<ExportOptions>(
      `/exports/company-sales/options?companyId=${encodeURIComponent(active.id)}`,
    ).then((result) => {
      if (cancelled) return;
      setItems(result.items);
      setCanViewFinance(result.canViewFinance);
      if (!result.canViewFinance) setExportFormat('detailed');
      setOptionsCompanyId(active.id);
      setColumns((current) =>
        result.canViewFinance
          ? current
          : current.filter((column) => !FINANCIAL_COLUMNS.includes(column)),
      );
    }).catch((error: unknown) => {
      if (cancelled) return;
      setOptionsError(true);
      toast.error(
        error instanceof Error ? error.message : 'Failed to load export options',
      );
    }).finally(() => {
      if (!cancelled) setOptionsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [active?.id, companyLoading, optionsRefresh]);

  useEffect(() => {
    setPreview(null);
    setMatrixPreview(null);
    setPreviewCriteriaKey('');
  }, [criteriaKey]);

  function applyPreset(preset: Exclude<DatePreset, 'custom'>) {
    const [nextFrom, nextTo] = presetRange(preset);
    setDatePreset(preset);
    setFrom(nextFrom);
    setTo(nextTo);
  }

  function changeFrom(value: string) {
    setDatePreset('custom');
    setFrom(value);
  }

  function changeTo(value: string) {
    setDatePreset('custom');
    setTo(value);
  }

  function toggleColumn(column: ExportColumn) {
    setColumns((current) =>
      current.includes(column)
        ? current.filter((item) => item !== column)
        : [...current, column],
    );
  }

  function selectAllColumns() {
    setColumns(visibleColumns.map((column) => column.key));
  }

  function clearColumns() {
    setColumns([]);
  }

  function updateSelectedItems(update: (current: string[]) => string[]) {
    setSelectedItemIds(update);
  }

  function selectAllFilteredItems() {
    const matchingIds = filteredItems.map((item) => item.id);
    updateSelectedItems((current) => [...new Set([...current, ...matchingIds])]);
  }

  function clearSelectedItems() {
    updateSelectedItems(() => []);
  }

  function toggleItem(itemId: string, checked: boolean) {
    updateSelectedItems((current) => checked
      ? current.includes(itemId) ? current : [...current, itemId]
      : current.filter((id) => id !== itemId));
  }

  async function loadPreview(offset = 0) {
    if (
      previewRequestLock.current ||
      !active ||
      invalidRange ||
      !optionsReady ||
      selectedItemIds.length === 0 ||
      columns.length === 0
    ) {
      return;
    }

    previewRequestLock.current = true;
    setPreviewLoading(true);
    if (offset === 0) {
      setPreview(null);
      setPreviewCriteriaKey('');
    }
    const requestCriteriaKey = criteriaKey;

    try {
      const result = await api.post<SalesPreview>(
        '/exports/company-sales/preview',
        {
          companyId: active.id,
          from,
          to,
          selectedItemIds,
          columns,
          offset,
        },
      );

      if (criteriaKeyRef.current !== requestCriteriaKey) return;

      if (offset === 0) {
        setPreview(result);
      } else {
        setPreview((current) => current
          ? { ...result, rows: [...current.rows, ...result.rows] }
          : result);
      }
      setPreviewCriteriaKey(requestCriteriaKey);

      if (result.itemCount === 0) {
        toast.toast(
          'info',
          'No matching sales were found for the selected items and period.',
        );
      }
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to load sales preview',
      );
    } finally {
      previewRequestLock.current = false;
      setPreviewLoading(false);
    }
  }

  async function loadStudentMatrixPreview(offset = 0) {
    if (
      previewRequestLock.current ||
      !active ||
      invalidRange ||
      !optionsReady ||
      !canViewFinance ||
      selectedItemIds.length === 0
    ) return;

    previewRequestLock.current = true;
    setPreviewLoading(true);
    if (offset === 0) {
      setPreview(null);
      setMatrixPreview(null);
      setPreviewCriteriaKey('');
    }
    const requestCriteriaKey = criteriaKey;
    try {
      const result = await api.post<StudentMatrixPreview>(
        '/exports/company-sales/student-matrix/preview',
        { companyId: active.id, from, to, selectedItemIds, offset },
      );
      if (criteriaKeyRef.current !== requestCriteriaKey) return;
      if (offset === 0) {
        setMatrixPreview(result);
      } else {
        setMatrixPreview((current) => current
          ? { ...result, rows: [...current.rows, ...result.rows] }
          : result);
      }
      setPreviewCriteriaKey(requestCriteriaKey);
      if (result.saleCount === 0) {
        toast.toast('info', 'No completed sales matched the selected items and period.');
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Failed to load matrix preview');
    } finally {
      previewRequestLock.current = false;
      setPreviewLoading(false);
    }
  }

  async function handleDownload() {
    if (
      downloadLock.current ||
      !active ||
      (exportFormat === 'detailed' ? !preview : !matrixPreview) ||
      !optionsReady ||
      previewCriteriaKey !== criteriaKey ||
      (exportFormat === 'detailed' ? preview?.itemCount === 0 : matrixPreview?.saleCount === 0) ||
      invalidRange ||
      selectedItemIds.length === 0 ||
      (exportFormat === 'detailed' && columns.length === 0) ||
      previewLoading
    ) {
      return;
    }

    downloadLock.current = true;
    setDownloading(true);
    try {
      await downloadExcel({
        companyId: active.id,
        from,
        to,
        selectedItemIds,
        columns,
      }, exportFormat);
      toast.success('Sales Excel file downloaded.');
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Excel download failed',
      );
    } finally {
      downloadLock.current = false;
      setDownloading(false);
    }
  }

  if (!canCreateExport) {
    return (
      <div className="exports-page">
        <PageHeader
          title="Sales Exports"
          subtitle="Select sales items and prepare a focused Excel export."
        />
        <section className="exports-panel exports-access-denied">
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
    <div className="exports-page space-y-4">
      <PageHeader
        title="Sales Exports"
        subtitle="Select a period, items and columns to prepare a sales spreadsheet."
      />

      <section className="exports-company-strip" aria-label="Selected company">
        <div className="exports-company-icon"><IconReceipt size={18} /></div>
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
          Change this in the company selector above
        </span>
      </section>

      <section className="exports-panel" aria-labelledby="exports-format-title">
        <div className="exports-section-heading">
          <div>
            <h2 id="exports-format-title">Export format</h2>
            <p>Choose the layout for the Excel workbook.</p>
          </div>
        </div>
        <div className="exports-column-options">
          <label className={`exports-column-option ${exportFormat === 'detailed' ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="sales-export-format"
              checked={exportFormat === 'detailed'}
              onChange={() => setExportFormat('detailed')}
            />
            <span className="exports-checkbox-mark">{exportFormat === 'detailed' && <IconCheck size={13} />}</span>
            <span>Detailed item lines</span>
          </label>
          <label className={`exports-column-option ${exportFormat === 'studentMatrix' ? 'is-selected' : ''} ${!canViewFinance ? 'opacity-50' : ''}`}>
            <input
              type="radio"
              name="sales-export-format"
              checked={exportFormat === 'studentMatrix'}
              disabled={!canViewFinance}
              onChange={() => setExportFormat('studentMatrix')}
            />
            <span className="exports-checkbox-mark">{exportFormat === 'studentMatrix' && <IconCheck size={13} />}</span>
            <span>Student-Wise Item Matrix</span>
          </label>
        </div>
        {exportFormat === 'studentMatrix' && (
          <p className="exports-inline-hint">
            Completed sales only; voided sales are excluded. Total Price requires Finance access. Selected items define the matrix columns and matching sales.
          </p>
        )}
        {!canViewFinance && (
          <p className="exports-inline-hint">The Student-Wise Item Matrix includes sale totals and requires Finance access.</p>
        )}
      </section>

      {!companyLoading && !active && (
        <section className="exports-panel">
          <EmptyState
            icon={<IconReceipt size={28} />}
            title="Select a company"
            description="Choose a company from the header before preparing an export."
          />
        </section>
      )}

      <section className="exports-panel" aria-labelledby="exports-period-title">
        <div className="exports-section-heading">
          <div>
            <span className="exports-step">01</span>
            <div>
              <h2 id="exports-period-title">Reporting period</h2>
              <p>Choose the completed-sale date range.</p>
            </div>
          </div>
          <div className="exports-period-summary">
            <IconCalendar size={15} />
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
                max={isValidDate(to) ? to : undefined}
                onChange={(event) => changeFrom(event.target.value)}
                aria-label="Start date"
              />
            </label>
            <span className="exports-date-separator">to</span>
            <label>
              <span>To</span>
              <input
                type="date"
                value={to}
                min={isValidDate(from) ? from : undefined}
                onChange={(event) => changeTo(event.target.value)}
                aria-label="End date"
              />
            </label>
          </div>
        </div>

        {invalidRange && (
          <p className="exports-inline-error" role="alert">
            Choose valid dates, with the end date on or after the start date.
          </p>
        )}
      </section>

      <section className="exports-panel" aria-labelledby="exports-items-title">
        <div className="exports-section-heading">
          <div>
            <span className="exports-step">02</span>
            <div>
              <h2 id="exports-items-title">Select items</h2>
              <p>Only sales containing selected items will be included.</p>
            </div>
          </div>
          <div className="exports-item-actions">
            <span className="exports-count">{selectedItemIds.length} selected</span>
            <button
              type="button"
              className="exports-text-button"
              onClick={selectAllFilteredItems}
              disabled={optionsLoading || filteredItems.length === 0}
            >
              Select all
            </button>
            <button
              type="button"
              className="exports-text-button"
              onClick={clearSelectedItems}
              disabled={selectedItemIds.length === 0}
            >
              Clear
            </button>
          </div>
        </div>

        <label className="exports-search">
          <IconSearch size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search items by SKU or name"
            placeholder="Search SKU, English or Sinhala name"
            value={itemQuery}
            onChange={(event) => setItemQuery(event.target.value)}
            disabled={optionsLoading || optionsError}
          />
        </label>

        {optionsLoading || (active && optionsCompanyId !== active.id && !optionsError) ? (
          <div className="exports-inline-state" role="status">Loading item catalogue…</div>
        ) : optionsError ? (
          <div className="exports-inline-state exports-inline-state-error">
            <span>Export options could not be loaded.</span>
            <button
              type="button"
              className="exports-text-button"
              onClick={() => setOptionsRefresh((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="exports-inline-state">No active items are available.</div>
        ) : filteredItems.length === 0 ? (
          <div className="exports-inline-state">No items match that search.</div>
        ) : (
          <div className="exports-item-list" role="group" aria-label="Available items">
            {filteredItems.map((item) => {
              const checked = selectedItemIds.includes(item.id);
              return (
                <label
                  className={`exports-item-option ${checked ? 'is-selected' : ''}`}
                  key={item.id}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => toggleItem(item.id, event.target.checked)}
                  />
                  <span className="exports-checkbox-mark">
                    {checked && <IconCheck size={13} />}
                  </span>
                  <span className="exports-item-copy">
                    <strong>{item.nameEn}</strong>
                    <span>
                      {item.nameSi && <span lang="si">{item.nameSi} · </span>}
                      SKU {item.sku}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}

        {selectedItems.length > 0 ? (
          <div className="exports-selected-items" aria-label="Selected items">
            {selectedItems.map((item) => (
              <span className="exports-selected-chip" key={item.id}>
                <span>{item.sku}</span>
                <button
                  type="button"
                  aria-label={`Remove ${item.nameEn} from selection`}
                  onClick={() => toggleItem(item.id, false)}
                >
                  <IconX size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="exports-inline-hint">
            Select at least one item to preview or export sales.
          </p>
        )}
      </section>

      {exportFormat === 'detailed' && <section className="exports-panel" aria-labelledby="exports-columns-title">
        <div className="exports-section-heading">
          <div>
            <span className="exports-step">03</span>
            <div>
              <h2 id="exports-columns-title">Excel columns</h2>
              <p>Choose which fields appear in the spreadsheet.</p>
            </div>
          </div>
          <div className="exports-column-actions">
            <span className="exports-count">{columns.length} selected</span>
            <button
              type="button"
              className="exports-text-button"
              onClick={selectAllColumns}
            >
              Select all
            </button>
            <button
              type="button"
              className="exports-text-button"
              onClick={clearColumns}
            >
              Clear
            </button>
          </div>
        </div>

        <div className="exports-column-groups">
          {COLUMN_GROUPS.map((group) => {
            const options = visibleColumns.filter(
              (column) => column.group === group.key,
            );
            if (options.length === 0) return null;

            return (
              <fieldset className="exports-column-group" key={group.key}>
                <legend>{group.label}</legend>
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
              </fieldset>
            );
          })}
        </div>
        {columns.length === 0 && (
          <p className="exports-inline-error" role="alert">
            Select at least one column before previewing or exporting.
          </p>
        )}
      </section>}

      <section className="exports-preview-actions">
        <div>
          <span className="exports-step">04</span>
          <div>
            <h2>Preview and export</h2>
            <p>Review a small sample before downloading the workbook.</p>
          </div>
        </div>
        <button
          type="button"
          className="exports-primary-button"
          disabled={
            !active ||
            invalidRange ||
            selectedItemIds.length === 0 ||
            (exportFormat === 'detailed' && columns.length === 0) ||
            optionsLoading ||
            optionsError ||
            !optionsReady ||
            previewLoading ||
            companyLoading
          }
          onClick={() => void (exportFormat === 'studentMatrix' ? loadStudentMatrixPreview() : loadPreview())}
        >
          {previewLoading ? 'Loading preview…' : exportFormat === 'studentMatrix' ? 'Preview matrix' : 'Preview sales'}
        </button>
      </section>

      {exportFormat === 'detailed' && preview && previewCriteriaKey === criteriaKey && (
        <section className="exports-preview-section" aria-label="Sales export preview">
          <div className="exports-preview-summary">
            <div><span>Company</span><strong>{preview.company.name}</strong></div>
            <div><span>Reporting period</span><strong>{formatRange(preview.from, preview.to)}</strong></div>
            <div><span>Matching bills</span><strong>{preview.saleCount.toLocaleString()}</strong></div>
            <div><span>Matching item lines</span><strong>{preview.itemCount.toLocaleString()}</strong></div>
            <div><span>Selected items</span><strong>{preview.selectedItemCount.toLocaleString()}</strong></div>
          </div>

          {preview.itemCount === 0 ? (
            <div className="exports-empty-match">
              <EmptyState
                icon={<IconReceipt size={28} />}
                title="No matching sales found"
                description="The selected items had no completed sales during this reporting period."
              />
            </div>
          ) : (
            <>
              <div className="exports-preview-table-wrap">
                <table className="exports-preview-table">
                  <thead>
                    <tr>
                      {selectedColumns.map((column) => (
                        <th key={column.key}>{column.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.id}>
                        {selectedColumns.map((column) => (
                          <td key={column.key}>
                            {formatPreviewCell(column.key, row[column.key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="exports-preview-footer">
                <span>
                  Showing {preview.rows.length.toLocaleString()} of {preview.itemCount.toLocaleString()} matching item lines
                </span>
                {preview.hasMore && (
                  <button
                    type="button"
                    className="exports-secondary-button"
                    disabled={previewLoading}
                    onClick={() => void loadPreview(preview.rows.length)}
                  >
                    {previewLoading ? 'Loading…' : 'Load more'}
                  </button>
                )}
              </div>

              <div className="exports-download-panel">
                <div>
                  <strong>Ready to export?</strong>
                  <p>
                    {formatRange(from, to)} · {selectedItemIds.length} items · {columns.length} columns
                  </p>
                  <p>
                    {preview.saleCount.toLocaleString()} bills · {preview.itemCount.toLocaleString()} item lines
                  </p>
                </div>
                <button
                  type="button"
                  className="exports-primary-button"
                  disabled={
                    downloading ||
                    !optionsReady ||
                    previewLoading ||
                    !active ||
                    invalidRange ||
                    selectedItemIds.length === 0 ||
                    columns.length === 0 ||
                    preview.itemCount === 0
                  }
                  onClick={() => void handleDownload()}
                >
                  <IconDownload size={16} />
                  {downloading ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {exportFormat === 'studentMatrix' && matrixPreview && previewCriteriaKey === criteriaKey && (
        <section className="exports-preview-section" aria-label="Student-Wise Item Matrix preview">
          <div className="exports-preview-summary">
            <div><span>Company</span><strong>{matrixPreview.company.name}</strong></div>
            <div><span>Reporting period</span><strong>{formatRange(matrixPreview.from, matrixPreview.to)}</strong></div>
            <div><span>Completed sales</span><strong>{matrixPreview.saleCount.toLocaleString()}</strong></div>
            <div><span>Item columns</span><strong>{matrixPreview.itemCount.toLocaleString()}</strong></div>
            <div><span>Voided sales</span><strong>Excluded</strong></div>
          </div>
          {matrixPreview.saleCount === 0 ? (
            <div className="exports-empty-match">
              <EmptyState
                icon={<IconReceipt size={28} />}
                title="No matching sales found"
                description="No completed sales included the selected items during this reporting period."
              />
            </div>
          ) : (
            <>
              <div className="exports-preview-table-wrap">
                <table className="exports-preview-table">
                  <thead><tr>
                    <th>Student Number</th><th>Student Barcode</th>
                    {matrixPreview.items.map((item) => <th key={item.id}>{item.label}</th>)}
                    <th>Total Price</th><th>Sale Number</th><th>Sale Date</th>
                  </tr></thead>
                  <tbody>{matrixPreview.rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.studentNumber}</td>
                      <td>{row.studentBarcode || '—'}</td>
                      {matrixPreview.items.map((item) => (
                        <td key={item.id} className={row.quantities[item.id] === 0 ? 'bg-slate-100 text-slate-500' : ''}>
                          {row.quantities[item.id] ?? 0}
                        </td>
                      ))}
                      <td>{money(row.totalPrice)}</td>
                      <td>{row.saleNumber}</td>
                      <td>{row.saleDate ? new Date(row.saleDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' }) : '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="exports-preview-footer">
                <span>Showing {matrixPreview.rows.length.toLocaleString()} of {matrixPreview.saleCount.toLocaleString()} sales</span>
                {matrixPreview.hasMore && (
                  <button
                    type="button"
                    className="exports-secondary-button"
                    disabled={previewLoading}
                    onClick={() => void loadStudentMatrixPreview(matrixPreview.rows.length)}
                  >
                    {previewLoading ? 'Loading…' : 'Load more'}
                  </button>
                )}
              </div>
              <div className="exports-download-panel">
                <div>
                  <strong>Ready to export?</strong>
                  <p>{formatRange(from, to)} · {matrixPreview.itemCount} item columns</p>
                  <p>{matrixPreview.saleCount.toLocaleString()} completed sales · voided sales excluded</p>
                </div>
                <button
                  type="button"
                  className="exports-primary-button"
                  disabled={downloading || previewLoading || !optionsReady || !active || matrixPreview.saleCount === 0}
                  onClick={() => void handleDownload()}
                >
                  <IconDownload size={16} />
                  {downloading ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
