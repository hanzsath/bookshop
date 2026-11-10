
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import './StockPage.css';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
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
} from '../components/icons';

interface StockItem {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: string;
  sellingPrice: string;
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
}

const reasonLabels: Record<string, string> = {
  purchase: 'Purchase / restock',
  return: 'Return',
  adjustment: 'Stock correction',
  opening_stock: 'Opening stock',
};

function isSaleMovement(movement: StockMovement) {
  const reason = movement.reason.toLowerCase();

  return (
    reason.includes('sale') ||
    reason.includes('bill') ||
    reason.includes('invoice')
  );
}

export default function StockPage() {
  const toast = useToast();

  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const [adjust, setAdjust] = useState<AdjustState | null>(null);
  const [saving, setSaving] = useState(false);

  // Stock history
  const [historyItem, setHistoryItem] = useState<StockItem | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  async function load() {
    try {
      const rows = await api.get<StockItem[]>('/stock');

      setItems(rows);
    } catch (e: any) {
      toast.error(e.message || 'Failed to load stock');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      a.sku.localeCompare(b.sku, undefined, {
        numeric: true,
        sensitivity: 'base',
      })
      );
  }, [items, q, filter]);

  // Open history for one SKU
  async function openHistory(item: StockItem) {
    setHistoryItem(item);
    setMovements([]);
    setHistoryLoading(true);

    try {
      const rows = await api.get<StockMovement[]>(
        `/stock/movements?itemId=${encodeURIComponent(item.id)}&limit=500`
      );

      // Hide sales and bill-related movements.
      // Keep manual stock additions and removals.
      const manualMovements = rows.filter(
        (movement) => !isSaleMovement(movement)
      );

      // Newest first
      manualMovements.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
      );

      setMovements(manualMovements);
    } catch (e: any) {
      toast.error(e.message || 'Failed to load stock history');
    } finally {
      setHistoryLoading(false);
    }
  }

  const stats = useMemo(() => {
    let low = 0;
    let out = 0;
    let ok = 0;

    for (const item of items) {
      const qty = item.inventory?.quantity ?? 0;
      const threshold = item.inventory?.lowStockThreshold ?? 10;

      if (qty <= 0) out++;
      else if (qty <= threshold) low++;
      else ok++;
    }

    return {
      low,
      out,
      ok,
      total: items.length,
    };
  }, [items]);

  function openAdjust(
    item: StockItem,
    direction: AdjustState['direction']
  ) {
    const current = item.inventory?.quantity ?? 0;

    setAdjust({
      item,
      direction,
      quantity: direction === 'set' ? current : 1,
      reason: direction === 'in' ? 'purchase' : 'adjustment',
      note: '',
    });
  }

  async function submitAdjust(e?: FormEvent) {
    e?.preventDefault();

    if (!adjust || saving) return;

    const { item, direction, quantity, reason, note } = adjust;
    const current = item.inventory?.quantity ?? 0;

    if (!Number.isInteger(quantity)) {
      toast.error('Enter a whole number');
      return;
    }

    if (direction === 'set' ? quantity < 0 : quantity < 1) {
      toast.error(
        direction === 'set'
          ? 'Quantity cannot be negative'
          : 'Quantity must be at least 1'
      );
      return;
    }

    if (direction === 'out' && quantity > current) {
      toast.error(`Only ${current} units are available`);
      return;
    }

    let delta = 0;

    if (direction === 'in') delta = quantity;
    else if (direction === 'out') delta = -quantity;
    else delta = quantity - current;

    if (delta === 0) {
      toast.error('Stock quantity has not changed');
      return;
    }

    setSaving(true);

    try {
      await api.post('/stock/movements', {
        itemId: item.id,
        quantityDelta: delta,
        reason,
        note: note.trim() || null,
      });

      toast.success(
        direction === 'set'
          ? `Stock set to ${quantity}`
          : `Stock ${delta > 0 ? 'increased' : 'reduced'} by ${Math.abs(delta)}`
      );

      setAdjust(null);

      await load();

      // Refresh selected SKU history if it is open.
      if (historyItem?.id === item.id) {
        await openHistory(item);
      }
    } catch (e: any) {
      toast.error(e.message || 'Failed to adjust stock');
    } finally {
      setSaving(false);
    }
  }

  const filterOptions: {
    value: Filter;
    label: string;
    count: number;
  }[] = [
    { value: 'all', label: 'All items', count: stats.total },
    { value: 'ok', label: 'In stock', count: stats.ok },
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

  return (
    <div className="stock-page space-y-6">
      <PageHeader
        title="Stock"
        subtitle="Monitor inventory and record stock changes."
      />

      <section aria-label="Stock overview" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: 'Total items',
            value: stats.total,
            hint: 'Tracked in inventory',
            color: 'text-slate-900',
            icon: <IconBox size={19} />,
            iconClass: 'bg-slate-100 text-slate-600 ring-slate-200',
          },
          {
            label: 'In stock',
            value: stats.ok,
            hint: 'Above the low-stock level',
            color: 'text-emerald-700',
            icon: <IconCheck size={19} />,
            iconClass: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
          },
          {
            label: 'Low stock',
            value: stats.low,
            hint: 'Needs attention soon',
            color: 'text-amber-700',
            icon: <IconWarning size={19} />,
            iconClass: 'bg-amber-50 text-amber-700 ring-amber-100',
          },
          {
            label: 'Out of stock',
            value: stats.out,
            hint: 'No units currently available',
            color: 'text-rose-700',
            icon: <IconX size={19} />,
            iconClass: 'bg-rose-50 text-rose-700 ring-rose-100',
          },
        ].map((stat, index) => (
          <div
            key={stat.label}
            className="stock-overview-card card relative p-4 sm:p-5"
          >
            <div
              className="stock-overview-content"
              style={{ animationDelay: `${index * 55}ms` }}
            >
            <div className="flex items-start justify-between gap-3">
              <span className="pt-1 text-xs font-semibold text-slate-500">
                {stat.label}
              </span>
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${stat.iconClass}`}
              >
                {stat.icon}
              </span>
            </div>

            <div
              className={`mt-3 text-3xl font-semibold leading-none tabular-nums ${stat.color}`}
            >
              {stat.value}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-500">{stat.hint}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Stock status</h2>
          <p className="mt-0.5 text-xs text-slate-500">Filter the inventory by availability.</p>
        </div>
        <div role="group" aria-label="Filter inventory by stock status" className="flex flex-wrap gap-2">
        {filterOptions.map((option) => {
          const active = filter === option.value;

          const colors: Record<Filter, string> = {
            all: active
              ? 'border-slate-800 bg-slate-800 text-white shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
            ok: active
              ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/60',
            low: active
              ? 'border-amber-600 bg-amber-500 text-white shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:bg-amber-50/60',
            out: active
              ? 'border-rose-700 bg-rose-700 text-white shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:bg-rose-50/60',
          };

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 focus-visible:ring-offset-2 motion-reduce:transition-none ${colors[option.value]}`}
            >
              {option.label}
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {option.count}
              </span>
            </button>
          );
        })}
        </div>
      </div>

      <section className="card overflow-hidden" aria-labelledby="inventory-heading">
        <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-r from-white to-emerald-50/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="inventory-heading" className="text-base font-semibold text-slate-900">Inventory</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
                {sortedItems.length} shown
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {stats.total} {stats.total === 1 ? 'item' : 'items'} in inventory · Sorted by SKU
            </p>
          </div>

          <div className="relative w-full sm:max-w-sm">
            <IconSearch
              size={17}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              className="form-input min-h-11 pl-10"
              placeholder="Search items or SKU..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search inventory"
            />
          </div>
        </div>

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
            title={
              q || filter !== 'all'
                ? 'No matching items'
                : 'No inventory yet'
            }
            description={
              q || filter !== 'all'
                ? 'Try another search or stock filter.'
                : 'Add items from the Items page to manage stock.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[1020px]">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Item</th>
                  <th className="table-num">Available</th>
                  <th className="table-num">Low at</th>
                  <th>Status</th>
                  <th className="min-w-[350px] text-right">Stock actions</th>
                </tr>
              </thead>

              <tbody>
                {sortedItems.map((item) => {
                  const qty = item.inventory?.quantity ?? 0;
                  const threshold =
                    item.inventory?.lowStockThreshold ?? 10;

                  const status =
                    qty <= 0 ? 'out' : qty <= threshold ? 'low' : 'ok';

                  const statusStyle = {
                    out: 'bg-rose-50 text-rose-700 ring-rose-600/15',
                    low: 'bg-amber-50 text-amber-800 ring-amber-600/15',
                    ok: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
                  }[status];

                  const actionButtonClass =
                    'stock-action inline-flex min-h-9 min-w-[82px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50';

                  return (
                    <tr key={item.id} className="stock-table-row">
                      <td>
                        <span className="table-mono rounded-md bg-slate-100 px-2 py-1 font-semibold text-slate-700">
                          {item.sku}
                        </span>
                      </td>

                      <td>
                        <div className="sinhala text-sm font-semibold text-slate-900">
                          {item.nameSi}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {item.nameEn}
                        </div>
                      </td>

                      <td className="table-num">
                        <span
                          className={`inline-flex min-w-12 justify-end rounded-lg px-2.5 py-1 text-lg font-bold tabular-nums ${
                            status === 'out'
                              ? 'bg-rose-50 text-rose-700'
                              : status === 'low'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {qty}
                        </span>
                      </td>

                      <td className="table-num font-medium text-slate-500">
                        {threshold}
                      </td>

                      <td>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyle}`}
                        >
                          {status === 'out' ? (
                            <IconWarning size={13} />
                          ) : status === 'low' ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          ) : (
                            <IconCheck size={13} />
                          )}

                          {status === 'out'
                            ? 'Out of stock'
                            : status === 'low'
                              ? 'Low stock'
                              : 'In stock'}
                        </span>
                      </td>

                      <td>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            className={`${actionButtonClass} border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100 focus-visible:ring-emerald-500`}
                            onClick={() => openAdjust(item, 'in')}
                            title="Add stock"
                            aria-label={`Stock in for ${item.nameEn} (${item.sku})`}
                          >
                            <IconPlus size={14} />
                            Stock In
                          </button>

                          <button
                            type="button"
                            className={`${actionButtonClass} border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-300 hover:bg-rose-100 focus-visible:ring-rose-500`}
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
                            className={`${actionButtonClass} border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 focus-visible:ring-indigo-500`}
                            onClick={() => openAdjust(item, 'set')}
                            title="Set exact stock quantity"
                            aria-label={`Set stock quantity for ${item.nameEn} (${item.sku})`}
                          >
                            <IconSettings size={14} />
                            Set
                          </button>

                          <button
                            type="button"
                            className={`${actionButtonClass} border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100 focus-visible:ring-blue-500`}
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
              className="btn-primary"
              disabled={saving || !adjust}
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
          <form id="stock-adjust-form" onSubmit={submitAdjust} className="space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-100 bg-gradient-to-r from-emerald-50/80 to-white p-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-100">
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

              <div className="flex items-center gap-3 border-l border-emerald-100 pl-3 sm:ml-auto sm:pl-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">SKU</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-slate-700">{adjust.item.sku}</div>
                </div>
                <div className="border-l border-emerald-100 pl-3 text-right sm:pl-4">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Current quantity</div>
                  <div className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
                    {currentQuantity}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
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
                  className="form-input min-h-14 text-2xl font-semibold tabular-nums"
                  value={adjust.quantity}
                  onChange={(e) =>
                    setAdjust({
                      ...adjust,
                      quantity:
                        e.target.value === ''
                          ? 0
                          : Number(e.target.value),
                    })
                  }
                  autoFocus
                />
              </div>

              <div>
                <label className="form-label" htmlFor="stock-adjust-reason">Reason</label>

                <select
                  id="stock-adjust-reason"
                  className="form-input min-h-14"
                  value={adjust.reason}
                  onChange={(e) =>
                    setAdjust({
                      ...adjust,
                      reason: e.target.value as MovementReason,
                    })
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
                onChange={(e) =>
                  setAdjust({ ...adjust, note: e.target.value })
                }
                placeholder="Invoice number or remark"
                maxLength={500}
                aria-describedby="stock-adjust-note-limit"
              />
              <p id="stock-adjust-note-limit" className="mt-1 text-right text-xs text-slate-400">
                {adjust.note.length}/500
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4" aria-live="polite">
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
                  <p className="mt-1 text-lg font-semibold tabular-nums text-slate-800">{currentQuantity}</p>
                </div>
                <span className="text-slate-300" aria-hidden="true">{adjust.direction === 'set' ? '→' : '＋'}</span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">
                    {adjust.direction === 'set' ? 'New quantity' : adjust.direction === 'in' ? 'Adding' : 'Removing'}
                  </p>
                  <p className={`mt-1 text-lg font-semibold tabular-nums ${adjust.direction === 'out' ? 'text-rose-700' : adjust.direction === 'in' ? 'text-emerald-700' : 'text-indigo-700'}`}>
                    {adjust.direction === 'out' ? '−' : adjust.direction === 'in' ? '+' : ''}{adjust.quantity}
                  </p>
                </div>
                <span className="text-slate-300" aria-hidden="true">→</span>
                <div className="min-w-0 border-l border-slate-200 pl-2 sm:pl-3">
                  <p className="text-[11px] font-semibold text-slate-600">Expected final</p>
                  <p className={`mt-1 text-2xl font-bold leading-none tabular-nums ${previewQuantity < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {previewQuantity}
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
          }
        }}
        title={
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-100">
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
                : `${movements.length} manual stock movement records`}
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setHistoryItem(null);
                setMovements([]);
              }}
              disabled={historyLoading}
            >
              Close History
            </button>
          </div>
        }
      >
        {historyItem && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-xs font-medium text-slate-500">SKU</p>
                <p className="mt-1.5 break-all font-mono text-sm font-semibold text-slate-900">{historyItem.sku}</p>
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3.5">
                <p className="text-xs font-medium text-emerald-700">Current stock</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-emerald-800">
                  {historyItem.inventory?.quantity ?? 0}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 sm:col-span-1">
                <p className="text-xs font-medium text-blue-700">Recorded manual changes</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-blue-800">{movements.length}</p>
              </div>
            </div>

            <div>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Stock In / Stock Out Records</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Manual stock changes only. Sales and bill movements are excluded.
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  Newest first
                </span>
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
              ) : movements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4">
                  <EmptyState
                    icon={<IconBox size={30} />}
                    title="No stock changes found"
                    description="Manual stock additions and removals for this SKU will appear here."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="table-base min-w-[820px]">
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Movement</th>
                        <th className="table-num">Quantity</th>
                        <th>Reason</th>
                        <th>Performed by</th>
                      </tr>
                    </thead>

                    <tbody>
                      {movements.map((movement) => {
                        const added = movement.quantityDelta > 0;

                        return (
                          <tr key={movement.id}>
                            <td className="whitespace-nowrap">
                              <div className="text-sm font-semibold text-slate-800">
                                {new Date(movement.createdAt).toLocaleDateString()}
                              </div>
                              <div className="mt-1 text-xs text-slate-500">
                                {new Date(movement.createdAt).toLocaleTimeString()}
                              </div>
                            </td>

                            <td>
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                                  added
                                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                    : 'bg-rose-50 text-rose-700 ring-rose-200'
                                }`}
                              >
                                {added ? <IconPlus size={13} /> : <span aria-hidden="true">−</span>}
                                {added ? 'Stock In' : 'Stock Out'}
                              </span>
                            </td>

                            <td className="table-num">
                              <span
                                className={`text-base font-bold tabular-nums ${
                                  added ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {added ? '+' : ''}
                                {movement.quantityDelta}
                              </span>
                              <span className="ml-1 text-xs text-slate-400">units</span>
                            </td>

                            <td>
                              <span className="text-sm text-slate-700">
                                {reasonLabels[movement.reason] || movement.reason}
                              </span>
                            </td>

                            <td>
                              <div className="text-sm font-semibold text-slate-800">
                                {movement.creator?.displayName || 'Unknown'}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500">
                                @{movement.creator?.username || 'No username'}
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

