import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { hasPermission } from '../lib/permissions';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import {
  IconWarning,
  IconCheck,
  IconBox,
  IconPlus,
  IconSearch,
} from '../components/icons';

interface LowStockItem {
  itemId: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  quantity: number;
  threshold: number;
  restoreQty: number;
  isOut: boolean;
  alertId: string | null;
  alertedAt: string | null;
}

interface HistoryAlert {
  id: string;
  itemId: string;
  quantityAtAlert: number;
  thresholdAtAlert: number;
  resolvedAt: string | null;
  createdAt: string;
  item: { id: string; sku: string; nameEn: string; nameSi: string };
}

type Tab = 'active' | 'history';

const PAGE_SIZE = 50;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function AlertsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canReorder = hasPermission(user, 'stock:adjust');

  const [tab, setTab] = useState<Tab>('active');

  // Active (live low-stock)
  const [live, setLive] = useState<LowStockItem[]>([]);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveErr, setLiveErr] = useState<string | null>(null);
  const [q, setQ] = useState('');

  // History
  const [history, setHistory] = useState<HistoryAlert[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyErr, setHistoryErr] = useState<string | null>(null);

  // Reorder modal
  const [reorderTarget, setReorderTarget] = useState<LowStockItem | null>(null);
  const [reorderQty, setReorderQty] = useState(0);
  const [reorderNote, setReorderNote] = useState('');
  const [reordering, setReordering] = useState(false);

  async function loadLive() {
    setLiveLoading(true);
    setLiveErr(null);
    try {
      const res = await api.get<{ items: LowStockItem[]; count: number }>(
        '/alerts/low-stock'
      );
      setLive(res.items);
    } catch (e: any) {
      setLiveErr(e.message || 'Failed to load');
    } finally {
      setLiveLoading(false);
    }
  }

  async function loadHistory(page: number) {
    setHistoryLoading(true);
    setHistoryErr(null);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      const res = await api.get<{
        items: HistoryAlert[];
        total: number;
        limit: number;
        offset: number;
      }>(`/alerts/history?${params.toString()}`);
      setHistory(res.items);
      setHistoryTotal(res.total);
    } catch (e: any) {
      setHistoryErr(e.message || 'Failed to load');
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => {
    if (tab === 'active') loadLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === 'history') loadHistory(historyPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, historyPage]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return live;
    return live.filter(
      (it) =>
        it.sku.toLowerCase().includes(needle) ||
        it.nameEn.toLowerCase().includes(needle) ||
        it.nameSi.toLowerCase().includes(needle)
    );
  }, [live, q]);

  function openReorder(item: LowStockItem) {
    setReorderTarget(item);
    setReorderQty(item.restoreQty > 0 ? item.restoreQty : 1);
    setReorderNote('');
  }

  async function submitReorder() {
    if (!canReorder || !reorderTarget) return;
    if (reorderQty <= 0) {
      toast.error('Quantity must be greater than zero');
      return;
    }
    setReordering(true);
    try {
      await api.post('/stock/movements', {
        itemId: reorderTarget.itemId,
        quantityDelta: reorderQty,
        reason: 'purchase',
        note: reorderNote.trim() || 'Restocked from low-stock alerts',
      });
      toast.success(
        `Added ${reorderQty} × ${reorderTarget.nameEn} to stock`
      );
      setReorderTarget(null);
      await loadLive();
    } catch (e: any) {
      toast.error(e.message || 'Failed to restock');
    } finally {
      setReordering(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(historyTotal / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Low-stock alerts"
        subtitle="Items currently at or below their low-stock threshold."
        actions={
          <Link to="/stock" className="btn-secondary btn-sm">
            <IconBox size={14} />
            Manage stock
          </Link>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={tab === 'active'}
          onClick={() => setTab('active')}
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
            tab === 'active'
              ? 'bg-brand-600 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
          }`}
        >
          <IconWarning size={14} />
          Active
          <span
            className={`ml-1 rounded-md px-1.5 py-0.5 text-xs ${
              tab === 'active' ? 'bg-white/20' : 'bg-slate-100'
            }`}
          >
            {live.length}
          </span>
        </button>
        <button
          type="button"
          aria-pressed={tab === 'history'}
          onClick={() => setTab('history')}
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
            tab === 'history'
              ? 'bg-brand-600 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
          }`}
        >
          <IconCheck size={14} />
          History
          <span
            className={`ml-1 rounded-md px-1.5 py-0.5 text-xs ${
              tab === 'history' ? 'bg-white/20' : 'bg-slate-100'
            }`}
          >
            {historyTotal}
          </span>
        </button>
      </div>

      {tab === 'active' && (
        <>
          {live.length > 0 && (
            <div className="card p-3">
              <div className="relative">
                <IconSearch
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  className="form-input pl-9"
                  placeholder="Search low-stock items…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
            </div>
          )}

          {liveLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="card h-24 animate-pulse bg-slate-100" />
              ))}
            </div>
          ) : liveErr ? (
            <div className="card card-pad border-red-200 bg-red-50 text-sm text-red-800">
              {liveErr}
              <button
                className="btn-secondary btn-sm ml-2"
                onClick={loadLive}
              >
                Retry
              </button>
            </div>
          ) : live.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<IconCheck size={32} />}
                title="All stocked up!"
                description="No items are currently below their low-stock threshold."
                action={
                  <Link to="/stock" className="btn-secondary btn-sm">
                    <IconBox size={14} />
                    View stock
                  </Link>
                }
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<IconSearch size={32} />}
                title="No items match your search"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((it) => (
                <AlertCard
                  key={it.itemId}
                  item={it}
                  canReorder={canReorder}
                  onReorder={() => openReorder(it)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'history' && (
        <div className="card overflow-hidden">
          {historyLoading ? (
            <div className="space-y-3 p-6">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-4">
                  <div className="h-4 flex-1 rounded bg-slate-100" />
                  <div className="h-4 w-24 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : historyErr ? (
            <div className="p-6 text-sm text-red-700">{historyErr}</div>
          ) : history.length === 0 ? (
            <EmptyState
              icon={<IconCheck size={32} />}
              title="No resolved alerts yet"
              description="When low-stock items are restocked, the alerts appear here."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>SKU</th>
                      <th className="table-num">Was at</th>
                      <th className="table-num">Threshold</th>
                      <th>Alerted</th>
                      <th>Resolved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <div className="sinhala text-sm font-medium text-slate-900">
                            {a.item.nameSi}
                          </div>
                          <div className="text-xs text-slate-500">
                            {a.item.nameEn}
                          </div>
                        </td>
                        <td className="table-mono text-slate-500">
                          {a.item.sku}
                        </td>
                        <td className="table-num tabular-nums">
                          {a.quantityAtAlert}
                        </td>
                        <td className="table-num tabular-nums text-slate-500">
                          {a.thresholdAtAlert}
                        </td>
                        <td className="text-xs text-slate-500">
                          {timeAgo(a.createdAt)}
                        </td>
                        <td className="text-xs text-emerald-700">
                          {a.resolvedAt ? timeAgo(a.resolvedAt) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
                  <div className="text-xs text-slate-500">
                    {historyPage * PAGE_SIZE + 1}–
                    {historyPage * PAGE_SIZE + history.length} of {historyTotal}
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="btn-secondary btn-sm"
                      disabled={historyPage === 0}
                      onClick={() => setHistoryPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      className="btn-secondary btn-sm"
                      disabled={historyPage + 1 >= totalPages}
                      onClick={() => setHistoryPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Reorder modal */}
      <Modal
        open={!!reorderTarget}
        onClose={() => !reordering && setReorderTarget(null)}
        title={
          reorderTarget ? `Restock — ${reorderTarget.nameEn}` : 'Restock'
        }
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setReorderTarget(null)}
              disabled={reordering}
            >
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={submitReorder}
              disabled={reordering || reorderQty <= 0}
            >
              <IconPlus size={14} />
              {reordering ? 'Restocking…' : `Add ${reorderQty} to stock`}
            </button>
          </>
        }
      >
        {reorderTarget && (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="sinhala text-sm font-medium text-slate-900">
                {reorderTarget.nameSi}
              </div>
              <div className="text-xs text-slate-500">
                {reorderTarget.nameEn} · {reorderTarget.sku}
              </div>
              <div className="mt-2 flex items-center gap-3 text-sm">
                <span className="text-slate-600">
                  Current: <strong>{reorderTarget.quantity}</strong>
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  Threshold: <strong>{reorderTarget.threshold}</strong>
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-amber-700">
                  Suggested: <strong>{reorderTarget.restoreQty}</strong>
                </span>
              </div>
            </div>

            <div>
              <label className="form-label" htmlFor="alert-reorder-quantity">
                Quantity to add <span className="text-red-500">*</span>
              </label>
              <input
                id="alert-reorder-quantity"
                type="number"
                min={1}
                className="form-input"
                value={reorderQty}
                onChange={(e) =>
                  setReorderQty(parseInt(e.target.value || '0', 10))
                }
                autoFocus
              />
              <p className="form-hint">
                Stock after: {reorderTarget.quantity + reorderQty} units
              </p>
            </div>

            <div>
              <label className="form-label" htmlFor="alert-reorder-note">Note (optional)</label>
              <input
                id="alert-reorder-note"
                className="form-input"
                value={reorderNote}
                onChange={(e) => setReorderNote(e.target.value)}
                placeholder="e.g., supplier invoice, batch number"
                maxLength={500}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------
// Individual alert card
// ----------------------------------------------------------------
function AlertCard({
  item,
  canReorder,
  onReorder,
}: {
  item: LowStockItem;
  canReorder: boolean;
  onReorder: () => void;
}) {
  const severity = item.isOut ? 'out' : 'low';

  return (
    <div
      className={`card card-pad ${
        severity === 'out'
          ? 'border-red-200 bg-red-50/30'
          : 'border-amber-200 bg-amber-50/20'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
              severity === 'out'
                ? 'bg-red-100 text-red-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            <IconWarning size={20} />
          </div>
          <div className="min-w-0">
            <div className="sinhala text-sm font-semibold text-slate-900">
              {item.nameSi}
            </div>
            <div className="text-xs text-slate-500">
              {item.nameEn} ·{' '}
              <span className="font-mono">{item.sku}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span
                className={
                  severity === 'out'
                    ? 'font-medium text-red-700'
                    : 'font-medium text-amber-700'
                }
              >
                {severity === 'out' ? 'Out of stock' : `Stock: ${item.quantity}`}
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600">
                Threshold: {item.threshold}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-medium text-slate-700">
                Restore {item.restoreQty} unit
                {item.restoreQty === 1 ? '' : 's'}
              </span>
              {item.alertedAt && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500">
                    Alerted {timeAgo(item.alertedAt)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          {canReorder && (
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={onReorder}
            >
              <IconPlus size={14} />
              Reorder
            </button>
          )}
          <Link
            to={`/stock?highlight=${item.itemId}`}
            className="btn-secondary btn-sm"
          >
            View in stock
          </Link>
        </div>
      </div>
    </div>
  );
}
