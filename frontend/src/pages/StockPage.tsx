
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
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

  const actionButtonClass =
    'inline-flex min-w-[72px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock"
        subtitle="Monitor inventory and record stock changes."
      />

      {/* Stock overview */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: 'Total items',
            value: stats.total,
            color: 'text-slate-900',
            icon: <IconBox size={17} />,
            iconClass: 'bg-slate-100 text-slate-600',
          },
          {
            label: 'In stock',
            value: stats.ok,
            color: 'text-emerald-700',
            icon: <IconCheck size={17} />,
            iconClass: 'bg-emerald-50 text-emerald-600',
          },
          {
            label: 'Low stock',
            value: stats.low,
            color: 'text-amber-700',
            icon: <IconWarning size={17} />,
            iconClass: 'bg-amber-50 text-amber-600',
          },
          {
            label: 'Out of stock',
            value: stats.out,
            color: 'text-red-700',
            icon: <IconWarning size={17} />,
            iconClass: 'bg-red-50 text-red-600',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="card p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {stat.label}
              </span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${stat.iconClass}`}
              >
                {stat.icon}
              </span>
            </div>

            <div
              className={`mt-2 text-2xl font-semibold tracking-tight ${stat.color}`}
            >
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {filterOptions.map((option) => {
          const active = filter === option.value;

          const colors: Record<Filter, string> = {
            all: active
              ? 'border-slate-800 bg-slate-800 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
            ok: active
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-200',
            low: active
              ? 'border-amber-500 bg-amber-500 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:border-amber-200',
            out: active
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:border-red-200',
          };

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${colors[option.value]}`}
            >
              {option.label}
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                  active ? 'bg-white/20' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {option.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Inventory */}
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Inventory
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {sortedItems.length} {sortedItems.length === 1 ? 'item' : 'items'} displayed
              {' · '}Sorted by SKU
            </p>
          </div>

          <div className="relative w-full sm:max-w-xs">
            <IconSearch
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              className="form-input pl-9"
              placeholder="Search items or SKU..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search inventory"
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-4 p-5" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="flex animate-pulse items-center gap-4"
              >
                <div className="h-4 w-16 rounded bg-slate-100" />
                <div className="h-4 flex-1 rounded bg-slate-100" />
                <div className="h-4 w-12 rounded bg-slate-100" />
                <div className="h-7 w-24 rounded bg-slate-100" />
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
            <table className="table-base">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Item</th>
                  <th className="table-num">Available</th>
                  <th className="table-num">Low at</th>
                  <th>Status</th>
                  <th className="min-w-[340px] text-right">Stock actions</th>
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
                    out: 'bg-red-50 text-red-700 ring-red-600/10',
                    low: 'bg-amber-50 text-amber-700 ring-amber-600/10',
                    ok: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10',
                  }[status];

                  return (
                    <tr key={item.id}>
                      <td className="table-mono font-medium text-slate-700">
                        {item.sku}
                      </td>

                      <td>
                        <div className="sinhala text-sm font-medium text-slate-900">
                          {item.nameSi}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {item.nameEn}
                        </div>
                      </td>

                      <td className="table-num">
                        <span
                          className={`font-semibold tabular-nums ${
                            status === 'out'
                              ? 'text-red-700'
                              : status === 'low'
                                ? 'text-amber-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {qty}
                        </span>
                      </td>

                      <td className="table-num text-slate-500">
                        {threshold}
                      </td>

                      <td>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusStyle}`}
                        >
                          {status === 'out' ? (
                            <IconWarning size={12} />
                          ) : status === 'low' ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          ) : (
                            <IconCheck size={12} />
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
                            className={`${actionButtonClass} border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 focus:ring-emerald-500`}
                            onClick={() => openAdjust(item, 'in')}
                            title="Add stock"
                          >
                            <IconPlus size={13} />
                            Stock In
                          </button>

                          <button
                            type="button"
                            className={`${actionButtonClass} border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100 focus:ring-red-500`}
                            onClick={() => openAdjust(item, 'out')}
                            title="Remove stock"
                            disabled={qty <= 0}
                          >
                            <span className="text-sm leading-none">−</span>
                            Stock Out
                          </button>

                          <button
                            type="button"
                            className={`${actionButtonClass} border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 focus:ring-indigo-500`}
                            onClick={() => openAdjust(item, 'set')}
                            title="Set exact stock quantity"
                          >
                            Set
                          </button>

                          <button
                            type="button"
                            className="inline-flex min-w-[82px] items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1"
                            onClick={() => void openHistory(item)}
                            title={`View history for ${item.sku}`}
                          >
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
      </div>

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
              type="button"
              className="btn-primary"
              onClick={() => void submitAdjust()}
              disabled={saving || !adjust}
            >
              {saving ? 'Saving...' : 'Apply changes'}
            </button>
          </>
        }
      >
        {adjust && (
          <form onSubmit={submitAdjust} className="space-y-3.5">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-slate-600 shadow-sm ring-1 ring-slate-200">
                <IconBox size={19} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="sinhala truncate text-sm font-semibold text-slate-900">
                  {adjust.item.nameSi}
                </div>
                <div className="mt-0.5 truncate text-xs text-slate-500">
                  {adjust.item.nameEn} · {adjust.item.sku}
                </div>
              </div>

              <div className="shrink-0 text-right">
                <div className="text-xs text-slate-500">Current</div>
                <div className="text-lg font-semibold tabular-nums text-slate-900">
                  {currentQuantity}
                </div>
              </div>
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
                className="form-input"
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
                className="form-input"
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
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">Current quantity</span>
                <span className="font-medium tabular-nums text-slate-700">
                  {currentQuantity}
                </span>
              </div>

              <div className="my-2 border-t border-dashed border-slate-200" />

              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600">
                  {adjust.direction === 'set'
                    ? 'New quantity'
                    : adjust.direction === 'in'
                      ? 'Quantity after adding'
                      : 'Quantity after removal'}
                </span>

                <span
                  className={`text-lg font-semibold tabular-nums ${
                    previewQuantity < 0
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {previewQuantity}
                </span>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Large stock history popup */}
      {historyItem && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !historyLoading) {
              setHistoryItem(null);
              setMovements([]);
            }
          }}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="stock-history-title"
          >
            {/* History header */}
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-7">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                  <IconBox size={22} />
                </div>

                <div className="min-w-0">
                  <h2
                    id="stock-history-title"
                    className="text-lg font-bold text-slate-900"
                  >
                    Stock Movement History
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    SKU: {historyItem.sku} · {historyItem.nameEn}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setHistoryItem(null);
                  setMovements([]);
                }}
                disabled={historyLoading}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                aria-label="Close stock history"
              >
                <span className="text-xl leading-none">×</span>
              </button>
            </div>

            {/* Item summary */}
            <div className="grid grid-cols-2 gap-3 border-b border-slate-100 px-5 py-4 sm:grid-cols-3 sm:px-7">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-xs font-medium text-slate-500">
                  SKU
                </p>
                <p className="mt-1 text-base font-bold text-slate-900">
                  {historyItem.sku}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-xs font-medium text-slate-500">
                  Current stock
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-slate-900">
                  {historyItem.inventory?.quantity ?? 0}
                </p>
              </div>

              <div className="col-span-2 rounded-xl border border-blue-100 bg-blue-50 p-3 sm:col-span-1">
                <p className="text-xs font-medium text-blue-600">
                  Recorded changes
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-blue-800">
                  {movements.length}
                </p>
              </div>
            </div>

            {/* History records */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Stock In / Stock Out Records
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Manual stock changes only. Sales and bill movements are excluded.
                  </p>
                </div>

                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  Newest first
                </span>
              </div>

              {historyLoading ? (
                <div className="space-y-4 py-6">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="animate-pulse rounded-xl border border-slate-100 p-4"
                    >
                      <div className="mb-3 h-4 w-1/4 rounded bg-slate-100" />
                      <div className="h-3 w-2/3 rounded bg-slate-100" />
                    </div>
                  ))}
                </div>
              ) : movements.length === 0 ? (
                <EmptyState
                  icon={<IconBox size={30} />}
                  title="No stock changes found"
                  description="Manual stock additions and removals for this SKU will appear here."
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[720px] text-left">
                    <thead className="sticky top-0 bg-slate-50">
                      <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-3">Date & Time</th>
                        <th className="px-4 py-3">Movement</th>
                        <th className="table-num px-4 py-3">Quantity</th>
                        <th className="px-4 py-3">Reason</th>
                        <th className="px-4 py-3">Performed by</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {movements.map((movement) => {
                        const added = movement.quantityDelta > 0;

                        return (
                          <tr
                            key={movement.id}
                            className="transition-colors hover:bg-slate-50"
                          >
                            <td className="whitespace-nowrap px-4 py-4">
                              <div className="text-sm font-medium text-slate-800">
                                {new Date(movement.createdAt).toLocaleDateString()}
                              </div>
                              <div className="mt-1 text-xs text-slate-400">
                                {new Date(movement.createdAt).toLocaleTimeString()}
                              </div>
                            </td>

                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                                  added
                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                    : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                                }`}
                              >
                                {added ? '+' : '−'}
                                {added ? 'Stock In' : 'Stock Out'}
                              </span>
                            </td>

                            <td className="table-num px-4 py-4">
                              <span
                                className={`text-base font-bold tabular-nums ${
                                  added ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {added ? '+' : ''}
                                {movement.quantityDelta}
                              </span>
                              <span className="ml-1 text-xs text-slate-400">
                                units
                              </span>
                            </td>

                            <td className="px-4 py-4">
                              <span className="text-sm text-slate-600">
                                {reasonLabels[movement.reason] ||
                                  movement.reason}
                              </span>
                            </td>

                            <td className="px-4 py-4">
                              <div className="text-sm font-semibold text-slate-800">
                                {movement.creator?.displayName || 'Unknown'}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-400">
                                {movement.creator?.username || 'No username'}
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

            {/* History footer */}
            <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
              <p className="text-xs text-slate-500">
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
          </div>
        </div>
      )}
    </div>
  );
}

