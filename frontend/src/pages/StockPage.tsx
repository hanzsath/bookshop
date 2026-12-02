
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import './StockPage.css';
import { useAuth } from '../lib/auth';
import { hasPermission } from '../lib/permissions';
import { isStockHistoryMovement, loadStockMovementPages } from '../lib/stock-history';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import { useToast } from '../components/ui/Toast';
import {
  IconSearch,
  IconBox,
  IconPlus,
  IconWarning,
  IconCheck,
  IconX,
  IconSettings,
  IconReceipt,
  IconDownload,
} from '../components/icons';
import Button from '../components/ui/Button';
import { isSupportedStockInResult } from '../lib/stock-in-rules';

interface StockItem {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice?: string;
  sellingPrice?: string;
  inventory?: {
    quantity: number;
    lowStockThreshold: number;
  };
}

type Filter = 'all' | 'low' | 'out' | 'ok';

type MovementReason =
  | 'purchase'
  | 'return'
  | 'adjustment'
  | 'opening_stock';

interface StockMovement {
  id: string;
  quantityDelta: number;
  reason: string;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
  item: {
    id: string;
    sku: string;
    nameEn: string;
    nameSi: string;
  };
  creator: {
    id: string;
    displayName: string;
    username: string;
  } | null;
}

interface AdjustState {
  item: StockItem;
  direction: 'in' | 'out' | 'set';
  quantity: number;
  reason: MovementReason;
  note: string;
  confirmedDestructiveChange: boolean;
}

const reasonLabels: Record<string, string> = {
  purchase: 'Purchase',
  return: 'Return',
  adjustment: 'Adjustment',
  opening_stock: 'Opening stock',
  void_reversal: 'Void reversal',
  other_invoice_edit: 'Others invoice edit',
};

const MAX_STOCK_QUANTITY = 2147483647;

function formatMovementDate(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function getStockError(
  reason: unknown,
  fallback: string,
  context: 'view' | 'adjust' = 'view',
): string {
  const failure = reason && typeof reason === 'object'
    ? reason as { status?: unknown; message?: unknown }
    : {};

  if (failure.status === 403) {
    return context === 'adjust'
      ? 'You do not have permission to adjust stock.'
      : 'You do not have permission to view this stock information.';
  }
  if (
    failure.status === 400 &&
    typeof failure.message === 'string' &&
    /cannot reduce stock below zero/i.test(failure.message)
  ) {
    return 'The stock changed before this update. Reload the page and check the current quantity.';
  }
  if (failure.status === 409 && context === 'adjust' && typeof failure.message === 'string') {
    return failure.message;
  }
  if (failure.status === 400 && context === 'adjust') {
    return 'Please check the quantity and adjustment reason.';
  }
  if (failure.status === 404 && context === 'adjust') return 'This item is no longer available.';
  return fallback;
}

export default function StockPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canAdjustStock = hasPermission(user, 'stock:adjust');

  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const [adjust, setAdjust] = useState<AdjustState | null>(null);
  const [saving, setSaving] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // Stock history
  const [historyItem, setHistoryItem] = useState<StockItem | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyReason, setHistoryReason] = useState('all');
  const [historyType, setHistoryType] = useState<'all' | 'increase' | 'decrease'>('all');
  const [historyPerformer, setHistoryPerformer] = useState('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const historyRequest = useRef<AbortController | null>(null);

  const skuCollator = useMemo(
    () => new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }),
    [],
  );

  async function load(signal?: AbortSignal): Promise<StockItem[] | null> {
    setLoadError(null);
    try {
      const rows = await api.get<StockItem[]>('/stock', { signal });
      if (signal?.aborted) return null;
      setItems(rows);
      setHistoryItem((current) =>
        current ? rows.find((item) => item.id === current.id) ?? current : null,
      );
      return rows;
    } catch (e: unknown) {
      if (!signal?.aborted) setLoadError(getStockError(e, 'Unable to load stock. Please try again.'));
      return null;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    const controller = historyRequest.current;
    historyRequest.current = null;
    controller?.abort();
  }, []);

  // Filter locally so summary counts remain based on the full inventory.
  const sortedItems = useMemo(() => {
    const query = q.trim().toLocaleLowerCase();

    return items
      .filter((item) => {
        const quantity = item.inventory?.quantity ?? 0;
        const threshold = item.inventory?.lowStockThreshold ?? 10;
        const matchesQuery =
          !query ||
          [item.sku, item.nameEn, item.nameSi].some((value) =>
            value.toLocaleLowerCase().includes(query),
          );
        const matchesFilter =
          filter === 'all' ||
          (filter === 'out' && quantity <= 0) ||
          (filter === 'low' && quantity > 0 && quantity <= threshold) ||
          (filter === 'ok' && quantity > threshold);

        return matchesQuery && matchesFilter;
      })
      .sort((a, b) =>
        skuCollator.compare(a.sku, b.sku) || a.nameEn.localeCompare(b.nameEn)
      );
  }, [items, q, filter, skuCollator]);

  // Open history for one SKU
  async function openHistory(item: StockItem, resetFilters = true) {
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    setHistoryItem(item);
    setMovements([]);
    setHistoryError(null);
    if (resetFilters) clearHistoryFilters();
    setHistoryLoading(true);

    try {
      const rows = await loadStockMovementPages<StockMovement>((cursor) => {
        const params = new URLSearchParams({ itemId: item.id, limit: '500' });
        if (cursor) params.set('cursor', cursor);
        return api.get<StockMovement[]>(`/stock/movements?${params.toString()}`, { signal: controller.signal });
      });
      if (controller.signal.aborted) return;
      rows.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
      );
      setMovements(rows.filter(isStockHistoryMovement));
    } catch (e: unknown) {
      if (controller.signal.aborted) return;
      setHistoryError(e instanceof Error && e.message
        ? e.message
        : getStockError(e, 'Unable to load movement history. Please try again.'));
    } finally {
      if (historyRequest.current === controller) {
        historyRequest.current = null;
        setHistoryLoading(false);
      }
    }
  }

  async function exportStockAdditionsPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const response = await fetch('/api/stock/additions/report.pdf', { credentials: 'include' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body.error === 'string' ? body.error : 'Unable to generate the Stock Addition Report.');
      }
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') ?? '';
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? 'Stock_Addition_Report.pdf';
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to generate the Stock Addition Report.');
    } finally {
      setExportingPdf(false);
    }
  }

  const stats = useMemo(() => {
    let low = 0;
    let out = 0;
    let units = 0;

    for (const item of items) {
      const qty = item.inventory?.quantity ?? 0;
      const threshold = item.inventory?.lowStockThreshold ?? 10;
      units += qty;

      if (qty <= 0) out++;
      else if (qty <= threshold) low++;
    }

    return {
      low,
      out,
      total: items.length,
      units,
    };
  }, [items]);

  function openAdjust(
    item: StockItem,
    direction: AdjustState['direction']
  ) {
    if (!canAdjustStock) return;
    const current = item.inventory?.quantity ?? 0;

    setAdjustError(null);
    setAdjust({
      item,
      direction,
      quantity: direction === 'set' ? current : 1,
      reason: direction === 'in' ? 'purchase' : 'adjustment',
      note: '',
      confirmedDestructiveChange: false,
    });
  }

  function changeAdjustmentDirection(direction: AdjustState['direction']) {
    if (!adjust) return;
    setAdjust({
      ...adjust,
      direction,
      quantity: direction === 'set' ? currentQuantity : 1,
      reason: direction === 'in' ? 'purchase' : 'adjustment',
      confirmedDestructiveChange: false,
    });
    setAdjustError(null);
  }

  async function submitAdjust(e?: FormEvent) {
    e?.preventDefault();

    if (!adjust || saving) return;

    const { item, direction, quantity, reason, note } = adjust;
    const current = item.inventory?.quantity ?? 0;

    if (!Number.isSafeInteger(quantity) || quantity > MAX_STOCK_QUANTITY) {
      setAdjustError('Enter a whole number within the supported stock range.');
      return;
    }

    if (direction === 'set' ? quantity < 0 : quantity < 1) {
      setAdjustError(
        direction === 'set'
          ? 'Stock quantity cannot be negative.'
          : 'Adjustment quantity must be at least 1.'
      );
      return;
    }

    if (direction === 'out' && quantity > current) {
      setAdjustError(`Only ${current.toLocaleString()} units are available.`);
      return;
    }

    let delta = 0;

    if (direction === 'in') delta = quantity;
    else if (direction === 'out') delta = -quantity;
    else delta = quantity - current;

    if (delta === 0) {
      setAdjustError('Stock quantity has not changed.');
      return;
    }

    if (previewQuantity < current && !adjust.confirmedDestructiveChange) {
      setAdjustError('Confirm the stock decrease before applying this change.');
      return;
    }

    const resultingQuantityIsSupported = direction === 'in'
      ? isSupportedStockInResult(current, quantity)
      : Number.isSafeInteger(current + delta) && current + delta >= 0 && current + delta <= MAX_STOCK_QUANTITY;
    if (!resultingQuantityIsSupported) {
      setAdjustError('The resulting stock quantity is outside the supported range.');
      return;
    }

    setSaving(true);
    setAdjustError(null);

    try {
      await api.post('/stock/movements', {
        itemId: item.id,
        ...(direction === 'set'
          ? { quantity, expectedQuantity: current }
          : { quantityDelta: delta }),
        reason,
        note: note.trim() || null,
      });

      toast.success(
        direction === 'set'
          ? `Stock set to ${quantity}`
          : `Stock ${delta > 0 ? 'increased' : 'reduced'} by ${Math.abs(delta)}`
      );

      setAdjust(null);

      const refreshedItems = await load();

      // Refresh selected SKU history if it is open.
      if (historyItem?.id === item.id) {
        const refreshedItem = refreshedItems?.find((row) => row.id === item.id) ?? item;
        await openHistory(refreshedItem);
      }
    } catch (e: unknown) {
      if (direction === 'set' && e instanceof Error && 'status' in e && e.status === 409) {
        const refreshedItem = (await load())?.find((row) => row.id === item.id);
        if (refreshedItem) {
          setAdjust((current) => current?.item.id === item.id
            ? { ...current, item: refreshedItem, confirmedDestructiveChange: false }
            : current);
          setAdjustError('Stock changed. Review the latest quantity before submitting again.');
          return;
        }
      }
      setAdjustError(getStockError(e, 'Unable to adjust stock. Please try again.', 'adjust'));
    } finally {
      setSaving(false);
    }
  }

  const historyReasons = useMemo(
    () => [...new Set([
      'opening_stock',
      'purchase',
      'return',
      'void_reversal',
      'adjustment',
      ...movements.map((movement) => movement.reason),
    ])].sort(),
    [movements],
  );
  const historyPerformers = useMemo(() => {
    const performers = new Map<string, string>();
    for (const movement of movements) {
      const id = movement.creator?.id ?? 'unknown';
      const name = movement.creator?.displayName?.trim() ||
        movement.creator?.username?.trim() ||
        'Unknown';
      performers.set(id, name);
    }
    return [...performers.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [movements]);
  const filteredMovements = useMemo(() => movements.filter((movement) => {
    const date = new Date(movement.createdAt);
    const movementDate = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
    return (
      (historyReason === 'all' || movement.reason === historyReason) &&
      (historyType === 'all' ||
        (historyType === 'increase' && movement.quantityDelta > 0) ||
        (historyType === 'decrease' && movement.quantityDelta < 0)) &&
      (historyPerformer === 'all' ||
        (movement.creator?.id ?? 'unknown') === historyPerformer) &&
      (!historyFrom || movementDate >= historyFrom) &&
      (!historyTo || movementDate <= historyTo)
    );
  }), [movements, historyReason, historyType, historyPerformer, historyFrom, historyTo]);

  function clearHistoryFilters() {
    setHistoryReason('all');
    setHistoryType('all');
    setHistoryPerformer('all');
    setHistoryFrom('');
    setHistoryTo('');
  }

  function clearStockFilters() {
    setQ('');
    setFilter('all');
  }

  const inStockCount = stats.total - stats.low - stats.out;
  const filterOptions: {
    value: Filter;
    label: string;
    count: number;
  }[] = [
    { value: 'all', label: 'All items', count: stats.total },
    { value: 'ok', label: 'In stock', count: inStockCount },
    { value: 'low', label: 'Low stock', count: stats.low },
    { value: 'out', label: 'Out of stock', count: stats.out },
  ];

  const currentQuantity = adjust?.item.inventory?.quantity ?? 0;

  const previewQuantity = !adjust
    ? 0
    : adjust.direction === 'in'
      ? currentQuantity + adjust.quantity
      : adjust.direction === 'out'
        ? currentQuantity - adjust.quantity
        : adjust.quantity;
  const reducesStock = Boolean(adjust && previewQuantity < currentQuantity);

  return (
    <div className="stock-page space-y-4 sm:space-y-5">
      <PageHeader
        title="Stock"
        subtitle="Monitor inventory and record stock changes."
        actions={(
          <Button type="button" variant="secondary" size="sm" disabled={exportingPdf} onClick={() => void exportStockAdditionsPdf()}>
            <IconDownload size={15} /> {exportingPdf ? 'Preparing PDF…' : 'Export PDF'}
          </Button>
        )}
      />

      <section aria-label="Stock overview" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          {
            label: 'Active items',
            value: stats.total,
            hint: 'Tracked inventory items',
            color: 'text-slate-900',
            icon: <IconBox size={19} />,
            iconClass: 'bg-slate-100 text-slate-600 ring-slate-200',
          },
          {
            label: 'Units in stock',
            value: stats.units,
            hint: 'Available units across items',
            color: 'text-[var(--color-success-text)]',
            icon: <IconCheck size={19} />,
            iconClass: 'bg-[var(--color-success-soft)] text-[var(--color-success-text)] ring-[var(--color-success-border)]',
          },
          {
            label: 'Low-stock items',
            value: stats.low,
            hint: 'Positive quantity at or below threshold',
            color: 'text-[var(--color-warning-text)]',
            icon: <IconWarning size={19} />,
            iconClass: 'bg-[var(--color-warning-soft)] text-[var(--color-warning-text)] ring-[var(--color-warning-border)]',
          },
          {
            label: 'Out-of-stock items',
            value: stats.out,
            hint: 'No units currently available',
            color: 'text-[var(--color-danger-text)]',
            icon: <IconX size={19} />,
            iconClass: 'bg-[var(--color-danger-soft)] text-[var(--color-danger-text)] ring-[var(--color-danger-border)]',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="stock-overview-card card relative p-3 sm:p-3.5"
          >
            <div className="stock-overview-content">
            <div className="flex items-start justify-between gap-3">
              <span className="pt-1 text-xs font-semibold text-slate-500">
                {stat.label}
              </span>
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${stat.iconClass}`}
              >
                {stat.icon}
              </span>
            </div>

            <div
              className={`mt-2 text-2xl font-semibold leading-none tabular-nums ${stat.color}`}
            >
              {loading ? '—' : Number(stat.value).toLocaleString()}
            </div>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">{stat.hint}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="stock-status-toolbar flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Stock status</h2>
          <p className="mt-0.5 text-xs text-slate-500">Filter the inventory by availability.</p>
        </div>
        <div role="group" aria-label="Filter inventory by stock status" className="flex flex-wrap gap-2">
        {filterOptions.map((option) => {
          const active = filter === option.value;

          const activeFilterClass = `stock-filter--active-${option.value}`;

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              disabled={loading}
              onClick={() => setFilter(option.value)}
              className={`stock-filter inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 focus-visible:ring-offset-2 ${active ? activeFilterClass : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'}`}
            >
              {option.label}
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                  active ? 'bg-white/80 text-current' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {loading ? '—' : option.count.toLocaleString()}
              </span>
            </button>
          );
        })}
        </div>
        {(q || filter !== 'all') && (
          <button type="button" className="btn-secondary btn-sm" onClick={clearStockFilters}>
            Clear filters
          </button>
        )}
      </div>

      <section className="card overflow-hidden" aria-labelledby="inventory-heading">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="inventory-heading" className="text-base font-semibold text-slate-900">Inventory</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
                {sortedItems.length} shown
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {stats.total} active {stats.total === 1 ? 'item' : 'items'} · Sorted by SKU
            </p>
          </div>

          <div className="relative w-full sm:max-w-sm">
            <IconSearch
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              className="form-input min-h-10 pl-9 pr-9"
              placeholder="Search items or SKU..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search inventory"
            />
            {q && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Clear inventory search"
                onClick={() => setQ('')}
              >
                <IconX size={15} />
              </button>
            )}
          </div>
        </div>

        {loadError && !loading && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <span>{loadError}</span>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setLoading(true);
                void load();
              }}
            >
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-3 p-4 sm:p-5" aria-label="Loading inventory" role="status">
            <span className="sr-only">Loading inventory</span>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="stock-skeleton-row flex items-center gap-4 rounded-lg px-2 py-3" aria-hidden="true">
                <div className="h-4 w-20 rounded bg-slate-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/5 rounded bg-slate-100" />
                  <div className="h-3 w-1/4 rounded bg-slate-50" />
                </div>
                <div className="h-6 w-12 rounded bg-slate-100" />
                <div className="h-7 w-28 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : sortedItems.length === 0 ? (
          <EmptyState
            icon={<IconBox size={30} />}
            title={q || filter !== 'all' ? 'No matching items' : 'No inventory yet'}
            description={q || filter !== 'all' ? 'Try another search or stock filter.' : 'Add items from the Items page to manage stock.'}
            action={q || filter !== 'all' ? (
              <button type="button" className="btn-secondary btn-sm" onClick={clearStockFilters}>
                Clear filters
              </button>
            ) : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[820px]">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Item</th>
                  <th className="table-num">Available</th>
                  <th className="table-num">Low at</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>

              <tbody>
                {sortedItems.map((item) => {
                  const qty = item.inventory?.quantity ?? 0;
                  const threshold =
                    item.inventory?.lowStockThreshold ?? 10;

                  const status =
                    qty <= 0 ? 'out' : qty <= threshold ? 'low' : 'ok';

                  const actionButtonClass =
                    'stock-action inline-flex min-w-[82px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50';

                  return (
                    <tr key={item.id} className="stock-table-row">
                      <td>
                        <span className="table-mono rounded-md bg-slate-100 px-2 py-1 font-semibold text-slate-700">
                          {item.sku}
                        </span>
                      </td>

                      <td className="stock-item-name">
                        <div className="sinhala truncate text-sm font-semibold text-slate-900" title={item.nameSi}>
                          {item.nameSi}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-slate-500" title={item.nameEn}>
                          {item.nameEn}
                        </div>
                      </td>

                      <td className="table-num">
                        <span className={`stock-quantity stock-quantity--${status}${qty < 0 ? ' stock-quantity--negative' : ''} inline-flex min-w-12 justify-end rounded-lg px-2.5 py-1 text-lg font-bold tabular-nums`}>
                          {qty.toLocaleString()}
                        </span>
                      </td>

                      <td className="table-num font-medium text-slate-500">
                        {threshold}
                      </td>

                      <td>
                        <Badge tone={status === 'out' ? 'danger' : status === 'low' ? 'warning' : 'success'}>
                          {status === 'out' ? (
                            <IconWarning size={13} />
                          ) : status === 'low' ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-warning)]" />
                          ) : (
                            <IconCheck size={13} />
                          )}

                          {status === 'out'
                            ? 'Out of stock'
                            : status === 'low'
                              ? 'Low stock'
                              : 'In stock'}
                        </Badge>
                      </td>

                      <td>
                        <div className={`flex justify-end gap-1 ${canAdjustStock ? 'stock-action-group' : ''}`}>
                          {canAdjustStock && (
                            <>
                          <button
                            type="button"
                            className={`${actionButtonClass} stock-action--in`}
                            onClick={() => openAdjust(item, 'in')}
                            title="Add stock"
                            aria-label={`Stock in for ${item.nameEn} (${item.sku})`}
                          >
                            <IconPlus size={14} />
                            Stock In
                          </button>

                          <button
                            type="button"
                            className={`${actionButtonClass} stock-action--out`}
                            onClick={() => openAdjust(item, 'out')}
                            title="Remove stock"
                            aria-label={`Stock out for ${item.nameEn} (${item.sku})`}
                            disabled={qty <= 0}
                          >
                            <span className="text-base leading-none" aria-hidden="true">−</span>
                            Stock Out
                          </button>

                          <button
                            type="button"
                            className={`${actionButtonClass} stock-action--set`}
                            onClick={() => openAdjust(item, 'set')}
                            title="Set exact stock quantity"
                            aria-label={`Set stock quantity for ${item.nameEn} (${item.sku})`}
                          >
                            <IconSettings size={14} />
                            Set
                          </button>
                            </>
                          )}

                          <button
                            type="button"
                            className={`${actionButtonClass} stock-action--history`}
                            onClick={() => void openHistory(item)}
                            title={`View history for ${item.sku}`}
                            aria-label={`View stock history for ${item.nameEn} (${item.sku})`}
                          >
                            <IconReceipt size={14} />
                            History
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Stock adjustment modal */}
      <Modal
        open={!!adjust}
        onClose={() => !saving && setAdjust(null)}
        title={
          adjust
            ? adjust.direction === 'in'
              ? 'Add stock'
              : adjust.direction === 'out'
                ? 'Remove stock'
                : 'Set stock quantity'
            : ''
        }
        description={adjust ? `${adjust.item.nameEn} · ${adjust.item.sku}` : undefined}
        size="lg"
        closeDisabled={saving}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setAdjust(null)}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              form="stock-adjust-form"
              className="btn-primary justify-center"
              disabled={saving || !adjust || (reducesStock && !adjust.confirmedDestructiveChange)}
            >
              {saving ? (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                'Apply changes'
              )}
            </button>
          </>
        }
      >
        {adjust && (
          <form id="stock-adjust-form" onSubmit={submitAdjust} className="stock-adjust-form space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-slate-200">
                <IconBox size={20} />
              </div>

              <div className="min-w-0 flex-1 basis-40">
                <div className="sinhala break-words text-sm font-semibold text-slate-900">
                  {adjust.item.nameSi}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {adjust.item.nameEn}
                </div>
              </div>

              <div className="flex items-center gap-3 border-l border-slate-200 pl-3 sm:ml-auto sm:pl-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">SKU</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-slate-700">{adjust.item.sku}</div>
                </div>
                <div className="border-l border-slate-200 pl-3 text-right sm:pl-4">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Current quantity</div>
                  <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                    {currentQuantity.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="form-label" htmlFor="stock-adjust-type">Adjustment type</label>
                <select
                  id="stock-adjust-type"
                  className="form-input min-h-10"
                  value={adjust.direction}
                  onChange={(event) => changeAdjustmentDirection(event.target.value as AdjustState['direction'])}
                >
                  <option value="in">Increase stock</option>
                  <option value="out">Decrease stock</option>
                  <option value="set">Set exact quantity</option>
                </select>
              </div>

              <div>
                <label className="form-label" htmlFor="stock-adjust-quantity">
                  {adjust.direction === 'set'
                    ? 'New quantity'
                    : 'Quantity to ' +
                      (adjust.direction === 'in' ? 'add' : 'remove')}
                </label>

                <input
                  id="stock-adjust-quantity"
                  type="number"
                  min={adjust.direction === 'set' ? 0 : 1}
                  max={adjust.direction === 'out' ? currentQuantity : undefined}
                  step={1}
                  required
                  className="form-input min-h-10 text-base font-semibold tabular-nums"
                  value={adjust.quantity}
                  onChange={(e) =>
                    {
                      setAdjust({
                        ...adjust,
                        quantity: e.target.value === '' ? 0 : Number(e.target.value),
                        confirmedDestructiveChange: false,
                      });
                      setAdjustError(null);
                    }
                  }
                  aria-invalid={Boolean(adjustError)}
                />
              </div>

              <div>
                <label className="form-label" htmlFor="stock-adjust-reason">Reason <span className="text-rose-500">*</span></label>

                <select
                  id="stock-adjust-reason"
                  className="form-input min-h-10"
                  value={adjust.reason}
                  onChange={(e) =>
                    {
                      setAdjust({ ...adjust, reason: e.target.value as MovementReason });
                      setAdjustError(null);
                    }
                  }
                >
                  {adjust.direction === 'in' && (
                    <>
                      <option value="purchase">Purchase / restock</option>
                      <option value="return">Customer return</option>
                      <option value="adjustment">Stock correction</option>
                      <option value="opening_stock">Opening stock</option>
                    </>
                  )}

                  {adjust.direction === 'out' && (
                    <>
                      <option value="adjustment">Correction / damage</option>
                      <option value="return">Return to supplier</option>
                    </>
                  )}

                  {adjust.direction === 'set' && (
                    <>
                      <option value="adjustment">Stock correction</option>
                      <option value="purchase">Purchase / restock</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="form-label" htmlFor="stock-adjust-note">
                Note{' '}
                <span className="font-normal text-slate-400">
                  (optional)
                </span>
              </label>

              <input
                id="stock-adjust-note"
                className="form-input"
                value={adjust.note}
                onChange={(e) => {
                  setAdjust({ ...adjust, note: e.target.value });
                  setAdjustError(null);
                }}
                placeholder="Invoice number or remark"
                maxLength={500}
                aria-describedby="stock-adjust-note-limit"
              />
              <p id="stock-adjust-note-limit" className="mt-1 text-right text-xs text-slate-400">
                {adjust.note.length}/500
              </p>
            </div>

            {reducesStock && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-700 focus:ring-amber-500"
                  checked={adjust.confirmedDestructiveChange}
                  onChange={(event) => {
                    setAdjust({ ...adjust, confirmedDestructiveChange: event.target.checked });
                    setAdjustError(null);
                  }}
                />
                <span>
                  Confirm the stock decrease to <strong className="tabular-nums">{previewQuantity.toLocaleString()}</strong> units.
                </span>
              </label>
            )}

            {adjust.direction === 'in' && previewQuantity < 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <IconWarning size={17} className="mt-0.5 shrink-0" />
                <span>Stock will remain negative after this adjustment.</span>
              </div>
            )}

            {adjustError && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
                <IconWarning size={17} className="mt-0.5 shrink-0" />
                <span>{adjustError}</span>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3" aria-live="polite">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Quantity preview</h3>
                  <p className="mt-0.5 text-xs text-slate-500">Expected stock after this change</p>
                </div>
                <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
                  {adjust.direction === 'in' ? 'Stock In' : adjust.direction === 'out' ? 'Stock Out' : 'Set quantity'}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 sm:gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Current</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-slate-800">
                    {currentQuantity.toLocaleString()}
                  </p>
                </div>
                <span className="text-slate-300" aria-hidden="true">{adjust.direction === 'set' ? '→' : '＋'}</span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">
                    {adjust.direction === 'set' ? 'New quantity' : adjust.direction === 'in' ? 'Adding' : 'Removing'}
                  </p>
                  <p className={`stock-preview--${adjust.direction} mt-1 text-lg font-semibold tabular-nums`}>
                    {adjust.direction === 'out' ? '−' : adjust.direction === 'in' ? '+' : ''}{adjust.quantity.toLocaleString()}
                  </p>
                </div>
                <span className="text-slate-300" aria-hidden="true">→</span>
                <div className="min-w-0 border-l border-slate-200 pl-2 sm:pl-3">
                  <p className="text-[11px] font-semibold text-slate-600">Expected final</p>
                  <p className={`stock-preview--${previewQuantity < 0 ? 'invalid' : 'final'} mt-1 text-2xl font-bold leading-none tabular-nums`}>
                    {previewQuantity.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={!!historyItem}
        onClose={() => {
          if (!historyLoading) {
            setHistoryItem(null);
            setMovements([]);
            setHistoryError(null);
          }
        }}
        title={
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
              <IconReceipt size={19} />
            </span>
            <span className="min-w-0">
              <span className="block text-base font-semibold text-slate-900">Stock Movement History</span>
              <span className="mt-0.5 block truncate text-xs font-normal text-slate-500">
                {historyItem?.sku} · {historyItem?.nameEn}
              </span>
            </span>
          </div>
        }
        size="xl"
        closeDisabled={historyLoading}
        footer={
          <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500" aria-live="polite">
              {historyLoading
                ? 'Loading stock records...'
                : `${movements.length} movement records`}
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setHistoryItem(null);
                setMovements([]);
                setHistoryError(null);
              }}
              disabled={historyLoading}
            >
              Close History
            </button>
          </div>
        }
      >
        {historyItem && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-xs font-medium text-slate-500">SKU</p>
                <p className="mt-1.5 break-all font-mono text-sm font-semibold text-slate-900">{historyItem.sku}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-xs font-medium text-slate-600">Current stock</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                  {historyItem.inventory?.quantity ?? 0}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-brand-100 bg-brand-50/60 p-3.5 sm:col-span-1">
                <p className="text-xs font-medium text-brand-700">Movement records</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-brand-800">{movements.length}</p>
              </div>
            </div>

            <div>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Stock movement records</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Stock-in and stock-out activity, including returns from voided bills. Sales are listed separately.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => historyItem && void openHistory(historyItem, false)}
                    disabled={historyLoading}
                  >
                    Refresh
                  </button>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                    Newest first
                  </span>
                </div>
              </div>

              <div className="stock-history-filters">
                <label>
                  <span className="form-label">From date</span>
                  <input
                    className="form-input min-h-9"
                    type="date"
                    value={historyFrom}
                    max={historyTo || undefined}
                    onChange={(event) => setHistoryFrom(event.target.value)}
                  />
                </label>
                <label>
                  <span className="form-label">To date</span>
                  <input
                    className="form-input min-h-9"
                    type="date"
                    value={historyTo}
                    min={historyFrom || undefined}
                    onChange={(event) => setHistoryTo(event.target.value)}
                  />
                </label>
                <label>
                  <span className="form-label">Reason</span>
                  <select
                    className="form-input min-h-9"
                    value={historyReason}
                    onChange={(event) => setHistoryReason(event.target.value)}
                  >
                    <option value="all">All reasons</option>
                    {historyReasons.map((reason) => (
                      <option key={reason} value={reason}>{reasonLabels[reason] ?? reason}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="form-label">Movement type</span>
                  <select
                    className="form-input min-h-9"
                    value={historyType}
                    onChange={(event) => setHistoryType(event.target.value as 'all' | 'increase' | 'decrease')}
                  >
                    <option value="all">All movements</option>
                    <option value="increase">Stock increases</option>
                    <option value="decrease">Stock decreases</option>
                  </select>
                </label>
                <label>
                  <span className="form-label">Performed by</span>
                  <select
                    className="form-input min-h-9"
                    value={historyPerformer}
                    onChange={(event) => setHistoryPerformer(event.target.value)}
                  >
                    <option value="all">Everyone</option>
                    {historyPerformers.map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </label>
                {(historyReason !== 'all' || historyType !== 'all' ||
                  historyPerformer !== 'all' || historyFrom || historyTo) && (
                  <button type="button" className="btn-secondary btn-sm" onClick={clearHistoryFilters}>
                    Clear filters
                  </button>
                )}
              </div>

              {historyLoading ? (
                <div className="space-y-2" role="status" aria-label="Loading stock history">
                  <span className="sr-only">Loading stock history</span>
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="stock-skeleton-row grid grid-cols-[1.2fr_1fr_0.7fr_1.2fr_1.2fr] items-center gap-4 rounded-lg border border-slate-100 px-4 py-4" aria-hidden="true">
                      <div className="space-y-2"><div className="h-3 w-3/4 rounded bg-slate-100" /><div className="h-3 w-1/2 rounded bg-slate-50" /></div>
                      <div className="h-6 w-20 rounded-full bg-slate-100" />
                      <div className="h-4 w-10 rounded bg-slate-100" />
                      <div className="h-4 w-3/4 rounded bg-slate-100" />
                      <div className="space-y-2"><div className="h-3 w-3/4 rounded bg-slate-100" /><div className="h-3 w-1/2 rounded bg-slate-50" /></div>
                    </div>
                  ))}
                </div>
              ) : historyError ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-800">
                  <span>{historyError}</span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => historyItem && void openHistory(historyItem, false)}
                  >
                    Try again
                  </button>
                </div>
              ) : filteredMovements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4">
                  <EmptyState
                    icon={<IconBox size={30} />}
                    title={movements.length ? 'No movements match these filters' : 'No movements found'}
                    description={movements.length ? 'Try another date range or clear the movement filters.' : 'Stock-in and stock-out changes for this item will appear here.'}
                    action={movements.length ? (
                      <button type="button" className="btn-secondary btn-sm" onClick={clearHistoryFilters}>
                        Clear filters
                      </button>
                    ) : undefined}
                  />
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="table-base min-w-[720px]">
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Movement</th>
                        <th className="table-num">Movement qty</th>
                        <th>Reason</th>
                        <th>Performed by</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredMovements.map((movement) => {
                        const added = movement.quantityDelta > 0;

                        return (
                          <tr key={movement.id}>
                            <td className="whitespace-nowrap">
                              <div className="text-sm font-semibold text-slate-800">
                                {formatMovementDate(movement.createdAt)}
                              </div>
                            </td>

                            <td>
                              <Badge tone={added ? 'success' : 'danger'}>
                                {added ? <IconPlus size={13} /> : <span aria-hidden="true">−</span>}
                                {added ? 'Stock In' : 'Stock Out'}
                              </Badge>
                            </td>

                            <td className="table-num">
                              <span
                                className={`stock-delta--${added ? 'in' : 'out'} text-base font-bold tabular-nums`}
                              >
                                {added ? '+' : ''}
                                {movement.quantityDelta.toLocaleString()}
                              </span>
                            </td>

                            <td>
                              <Badge tone="neutral" className="stock-reason-badge">
                                {reasonLabels[movement.reason] || movement.reason}
                              </Badge>
                            </td>

                            <td>
                              <div className="text-sm font-semibold text-slate-800">
                                {movement.creator?.displayName?.trim() ||
                                  movement.creator?.username?.trim() ||
                                  'Unknown'}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

