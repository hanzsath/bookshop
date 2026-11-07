import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import {
  IconPlus,
  IconBox,
  IconSearch,
  IconWarning,
  IconTrash,
} from '../components/icons';
import { useToast } from '../components/ui/Toast';

interface Item {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: string;
  marketPrice: string | null;   // NEW (nullable per DB)
  sellingPrice: string;
  isActive: boolean;
  studentBillingEnabled: boolean;
  inventory?: {
    quantity: number;
    lowStockThreshold: number;
  };
}

type ItemForm = {
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: string;
  marketPrice: string;          // NEW
  sellingPrice: string;
  openingStock: string;
  lowStockThreshold: string;
  isActive: boolean;
  studentBillingEnabled: boolean;
};

type EditForm = {
  nameEn: string;
  nameSi: string;
  costPrice: string;
  marketPrice: string;          // NEW
  sellingPrice: string;
  lowStockThreshold: string;
  isActive: boolean;
  studentBillingEnabled: boolean;
};

const MAX_PRICE = 9999999999.99;
const MAX_INVENTORY_INTEGER = 2147483647;

const initialForm: ItemForm = {
  sku: '',
  nameEn: '',
  nameSi: '',
  costPrice: '',
  marketPrice: '',              // NEW — empty = no MRP
  sellingPrice: '',
  openingStock: '0',
  lowStockThreshold: '10',
  isActive: true,
  studentBillingEnabled: true,
};

const skuCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

const currency = new Intl.NumberFormat('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount) ? currency.format(amount) : '—';
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function parsePrice(value: string): number | null {
  const trimmed = value.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(trimmed)) return null;

  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount <= MAX_PRICE ? amount : null;
}

// NEW: discount % vs MRP, or null if no MRP / not discounted
function discountPercent(item: Item): number | null {
  if (item.marketPrice == null || item.marketPrice === '') return null;
  const mp = Number(item.marketPrice);
  const sp = Number(item.sellingPrice);
  if (!Number.isFinite(mp) || !Number.isFinite(sp) || mp <= 0 || sp >= mp) {
    return null;
  }
  return Math.round(((mp - sp) / mp) * 1000) / 10;
}

export default function ItemsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canEditItems = user?.role === 'admin' || user?.role === 'superadmin';

  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState<ItemForm>({ ...initialForm });
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  const [editTarget, setEditTarget] = useState<Item | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    nameEn: '',
    nameSi: '',
    costPrice: '',
    marketPrice: '',            // NEW
    sellingPrice: '',
    lowStockThreshold: '10',
    isActive: true,
    studentBillingEnabled: true,
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadItems() {
    setLoading(true);
    setLoadError(null);

    try {
      const qs = showInactive ? '?includeInactive=true' : '';
      const result = await api.get<Item[]>(`/items${qs}`);
      setItems(Array.isArray(result) ? result : []);
    } catch (error: unknown) {
      setLoadError(errorMessage(error, 'Unable to load items.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showInactive]);

  function updateField(field: keyof ItemForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErr(null);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    setErr(null);

    const cost = parsePrice(form.costPrice);
    const selling = parsePrice(form.sellingPrice);
    const openingStock = Number(form.openingStock);
    const threshold = Number(form.lowStockThreshold);

    if (!form.sku.trim() || !form.nameSi.trim() || !form.nameEn.trim()) {
      setErr('SKU and both item names are required.');
      return;
    }

    if (
      cost === null ||
      selling === null
    ) {
      setErr('Enter cost and selling prices from 0 to 9,999,999,999.99 with up to two decimal places.');
      return;
    }

    // NEW: validate market price if entered
    let marketPrice: number | null = null;
    if (form.marketPrice.trim() !== '') {
      const mp = parsePrice(form.marketPrice);
      if (mp === null) {
        setErr('Enter a market price from 0 to 9,999,999,999.99 with up to two decimal places, or leave it empty.');
        return;
      }
      marketPrice = mp;
    }

    if (
      form.openingStock.trim() === '' ||
      !Number.isInteger(openingStock) ||
      openingStock < 0 ||
      openingStock > MAX_INVENTORY_INTEGER ||
      form.lowStockThreshold.trim() === '' ||
      !Number.isInteger(threshold) ||
      threshold < 0 ||
      threshold > MAX_INVENTORY_INTEGER
    ) {
      setErr('Stock values must be whole numbers from 0 to 2,147,483,647.');
      return;
    }

    setSaving(true);

    try {
      await api.post('/items', {
        sku: form.sku.trim(),
        nameEn: form.nameEn.trim(),
        nameSi: form.nameSi.trim(),
        costPrice: cost,
        marketPrice,
        sellingPrice: selling,
        openingStock,
        lowStockThreshold: threshold,
        isActive: form.isActive,
        studentBillingEnabled: form.studentBillingEnabled,
      });

      const createdInactive = !form.isActive;
      setForm({ ...initialForm });
      if (createdInactive && !showInactive) {
        setShowInactive(true);
      } else {
        await loadItems();
      }
      toast.success('Item added successfully.');
    } catch (error: unknown) {
      const message = errorMessage(error, 'Failed to add item.');
      setErr(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  // Edit item
  function openEdit(item: Item) {
    setEditTarget(item);
    setEditForm({
      nameEn: item.nameEn,
      nameSi: item.nameSi,
      costPrice: String(item.costPrice),
      marketPrice:
        item.marketPrice == null ? '' : String(item.marketPrice),  // NEW
      sellingPrice: String(item.sellingPrice),
      lowStockThreshold: String(item.inventory?.lowStockThreshold ?? 10),
      isActive: item.isActive,
      studentBillingEnabled: item.studentBillingEnabled,
    });
    setEditErr(null);
  }

  function closeEdit() {
    if (editSaving) return;
    setEditTarget(null);
    setEditErr(null);
  }

  async function submitEdit(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();

    if (!editTarget || editSaving) return;
    setEditErr(null);

    if (!editForm.nameEn.trim() || !editForm.nameSi.trim()) {
      setEditErr('Both item names are required.');
      return;
    }

    if (
      editForm.costPrice.trim() === '' ||
      editForm.sellingPrice.trim() === '' ||
      editForm.lowStockThreshold.trim() === ''
    ) {
      setEditErr('Complete all fields.');
      return;
    }

    const cost = parsePrice(editForm.costPrice);
    const selling = parsePrice(editForm.sellingPrice);
    const threshold = Number(editForm.lowStockThreshold);

    if (cost === null) {
      setEditErr('Enter a cost price from 0 to 9,999,999,999.99 with up to two decimal places.');
      return;
    }

    if (selling === null) {
      setEditErr('Enter a selling price from 0 to 9,999,999,999.99 with up to two decimal places.');
      return;
    }

    // NEW: validate market price if entered
    let marketPrice: number | null = null;
    if (editForm.marketPrice.trim() !== '') {
      const mp = parsePrice(editForm.marketPrice);
      if (mp === null) {
        setEditErr('Enter a market price from 0 to 9,999,999,999.99 with up to two decimal places, or leave it empty.');
        return;
      }
      marketPrice = mp;
    }

    if (!Number.isInteger(threshold) || threshold < 0 || threshold > MAX_INVENTORY_INTEGER) {
      setEditErr('Low-stock threshold must be a whole number from 0 to 2,147,483,647.');
      return;
    }

    setEditSaving(true);

    try {
      await api.patch(`/items/${editTarget.id}`, {
        nameEn: editForm.nameEn.trim(),
        nameSi: editForm.nameSi.trim(),
        costPrice: cost,
        marketPrice,               // NEW (null clears)
        sellingPrice: selling,
        lowStockThreshold: threshold,
        isActive: editForm.isActive,
        studentBillingEnabled: editForm.studentBillingEnabled,
      });

      toast.success('Item updated.');
      setEditTarget(null);
      await loadItems();
    } catch (error: unknown) {
      const message = errorMessage(error, 'Failed to update item.');
      setEditErr(message);
      toast.error(message);
    } finally {
      setEditSaving(false);
    }
  }

  // Deactivate item
  async function submitDelete() {
    if (!deleteTarget || deleting) return;

    setDeleting(true);

    try {
      const res = await api.del<{
        ok: boolean;
        warning?: string | null;
      }>(`/items/${deleteTarget.id}`);

      toast.success('Item deactivated.');

      if (res?.warning) toast.toast('info', res.warning);

      setDeleteTarget(null);
      await loadItems();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to deactivate item.'));
    } finally {
      setDeleting(false);
    }
  }

  async function reactivate(item: Item) {
    try {
      await api.patch(`/items/${item.id}`, { isActive: true });
      toast.success('Item reactivated.');
      await loadItems();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to reactivate item.'));
    }
  }

  // Inventory summary and search
  const filtered = useMemo(() => {
    const query = q.trim().toLocaleLowerCase();
    const base = showInactive
      ? items
      : items.filter((item) => item.isActive !== false);

    // Natural sorting keeps numeric SKU sequences in the expected order:
    // 1, 2, 3 ... 10 (and PEN-2 before PEN-10).
    const sorted = [...base].sort(
      (a, b) =>
        skuCollator.compare(a.sku, b.sku) ||
        a.nameEn.localeCompare(b.nameEn),
    );

    if (!query) return sorted;

    return sorted.filter((item) =>
      [item.sku, item.nameEn, item.nameSi].some((value) =>
        value.toLocaleLowerCase().includes(query),
      ),
    );
  }, [items, q, showInactive]);

  const inventorySummary = useMemo(() => {
    const activeItems = items.filter((item) => item.isActive !== false);

    return activeItems.reduce(
      (summary, item) => {
        const stock = item.inventory?.quantity ?? 0;
        const threshold = item.inventory?.lowStockThreshold ?? 10;

        summary.total += 1;
        if (stock <= 0) summary.outOfStock += 1;
        else if (stock <= threshold) summary.lowStock += 1;
        return summary;
      },
      { total: 0, lowStock: 0, outOfStock: 0 },
    );
  }, [items]);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Items & Inventory"
        subtitle="Manage your shared catalogue, prices and stock levels."
      />

      <section aria-label="Inventory overview" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-4 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-600">Active items</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">
                {loading ? '—' : inventorySummary.total.toLocaleString()}
              </p>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-brand-600 shadow-sm ring-1 ring-brand-100">
              <IconBox size={19} />
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">In your shared catalogue</p>
        </div>

        <div className="rounded-2xl border border-amber-100 bg-amber-50/60 px-4 py-4 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-600">Low stock</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">
                {loading ? '—' : inventorySummary.lowStock.toLocaleString()}
              </p>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-amber-600 shadow-sm ring-1 ring-amber-100">
              <IconWarning size={19} />
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">At or below their alert level</p>
        </div>

        <div className="rounded-2xl border border-rose-100 bg-rose-50/60 px-4 py-4 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-600">Out of stock</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">
                {loading ? '—' : inventorySummary.outOfStock.toLocaleString()}
              </p>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-rose-600 shadow-sm ring-1 ring-rose-100">
              <IconBox size={19} />
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">Items that need replenishing</p>
        </div>
      </section>

      {canEditItems && (
      <section className="card overflow-hidden border-slate-200/70 shadow-[0_8px_28px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-3 border-b border-slate-100 bg-white px-5 py-4 sm:px-6">
          <div className="rounded-xl bg-brand-50 p-2.5 text-brand-600 ring-1 ring-brand-100/80">
            <IconPlus size={18} />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Add new item
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Add an item, its prices and opening stock.
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-5 bg-white/70 p-5 sm:p-6">
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Item details
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="item-sku" className="form-label">
                  SKU <span className="text-rose-500">*</span>
                </label>
                <input
                  id="item-sku"
                  className="form-input"
                  value={form.sku}
                  onChange={(e) => updateField('sku', e.target.value)}
                  placeholder="e.g. PEN-001"
                  autoComplete="off"
                  required
                  maxLength={60}
                />
              </div>

              <div>
                <label htmlFor="item-name-si" className="form-label">
                  Sinhala name <span className="text-rose-500">*</span>
                </label>
                <input
                  id="item-name-si"
                  className="form-input sinhala"
                  value={form.nameSi}
                  onChange={(e) => updateField('nameSi', e.target.value)}
                  placeholder="භාණ්ඩයේ නම"
                  required
                  maxLength={200}
                />
              </div>

              <div>
                <label htmlFor="item-name-en" className="form-label">
                  English name <span className="text-rose-500">*</span>
                </label>
                <input
                  id="item-name-en"
                  className="form-input"
                  value={form.nameEn}
                  onChange={(e) => updateField('nameEn', e.target.value)}
                  placeholder="Item name"
                  required
                  maxLength={200}
                />
              </div>

            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pricing
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="item-cost" className="form-label">
                  Cost price (LKR) <span className="text-rose-500">*</span>
                </label>
                <input
                  id="item-cost"
                  className="form-input"
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  value={form.costPrice}
                  onChange={(e) => updateField('costPrice', e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>

              {/* NEW: market price */}
              <div>
                <label htmlFor="item-market" className="form-label">
                  Market price (LKR)
                </label>
                <input
                  id="item-market"
                  className="form-input"
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  value={form.marketPrice}
                  onChange={(e) => updateField('marketPrice', e.target.value)}
                  placeholder="Leave empty if unknown"
                />
              </div>

              <div>
                <label htmlFor="item-selling" className="form-label">
                  Selling price (LKR) <span className="text-rose-500">*</span>
                </label>
                <input
                  id="item-selling"
                  className="form-input"
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  value={form.sellingPrice}
                  onChange={(e) => updateField('sellingPrice', e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>

            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Inventory
            </h3>
            <p className="mb-3 text-sm text-slate-500">
              Opening stock sets the starting inventory quantity and records an opening stock movement when above zero.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="item-opening-stock" className="form-label">
                  Opening stock quantity
                </label>
                <input
                  id="item-opening-stock"
                  className="form-input"
                  type="number"
                  min="0"
                  max={MAX_INVENTORY_INTEGER}
                  step="1"
                  value={form.openingStock}
                  onChange={(e) => updateField('openingStock', e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="item-threshold" className="form-label">
                  Low-stock threshold
                </label>
                <input
                  id="item-threshold"
                  className="form-input"
                  type="number"
                  min="0"
                  max={MAX_INVENTORY_INTEGER}
                  step="1"
                  value={form.lowStockThreshold}
                  onChange={(e) => updateField('lowStockThreshold', e.target.value)}
                  required
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Availability
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label htmlFor="item-active" className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
                <input
                  id="item-active"
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">Active item</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">Inactive items are unavailable in new sales and can be reactivated later.</span>
                </span>
              </label>
              <label htmlFor="item-student-billing" className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
                <input
                  id="item-student-billing"
                  type="checkbox"
                  checked={form.studentBillingEnabled}
                  onChange={(event) => setForm((current) => ({ ...current, studentBillingEnabled: event.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">Available for Student Billing</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">Turning this off does not deactivate the item or remove it from Others Billing.</span>
                </span>
              </label>
            </div>
          </div>

          {err && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
            >
              <IconWarning size={17} />
              <span>{err}</span>
            </div>
          )}

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-w-36 justify-center disabled:cursor-not-allowed disabled:opacity-60"
            >
              <IconPlus size={16} />
              {saving ? 'Adding…' : 'Add item'}
            </button>
          </div>
        </form>
      </section>
      )}

      {/* Catalogue table */}
      <section className="card overflow-hidden border-slate-200/70 shadow-[0_8px_28px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-4 border-b border-slate-100 bg-white/80 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="font-semibold text-slate-900">Item catalogue</h2>
            <p className="mt-1 text-sm text-slate-500">
              {filtered.length} of {items.length} items
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Show inactive
            </label>

            <div className="relative w-full sm:w-72">
              <IconSearch
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="form-input pl-9 pr-8"
                placeholder="Search SKU or item name…"
                aria-label="Search items"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 text-lg leading-none text-slate-400 hover:text-slate-700"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5" role="status" aria-live="polite">
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-50" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-50" />
            <p className="text-sm text-slate-500">Loading inventory…</p>
          </div>
        ) : loadError ? (
          <div className="p-8 text-center">
            <div className="mx-auto flex max-w-md flex-col items-center gap-3">
              <IconWarning size={28} />
              <p className="text-sm text-rose-600">{loadError}</p>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void loadItems()}
              >
                Try again
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<IconBox size={32} />}
            title={q.trim() ? 'No items match your search' : 'No items yet'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[1040px]">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Item</th>
                  <th className="table-num">Cost</th>
                  <th className="table-num">Market</th>   {/* NEW */}
                  <th className="table-num">Selling</th>
                  <th className="table-num">Stock</th>
                  <th>Status</th>
                  <th>Student Billing</th>
                  {canEditItems && <th className="w-36 text-right">Actions</th>}
                </tr>
              </thead>

              <tbody>
                {filtered.map((item) => {
                  const stock = item.inventory?.quantity ?? 0;
                  const threshold = item.inventory?.lowStockThreshold ?? 10;
                  const inactive = item.isActive === false;
                  const discount = discountPercent(item);          // NEW

                  const status = inactive
                    ? 'inactive'
                    : stock <= 0
                      ? 'out'
                      : stock <= threshold
                        ? 'low'
                        : 'healthy';

                  const statusClasses: Record<string, string> = {
                    inactive: 'bg-slate-100 text-slate-500 ring-slate-300/30',
                    out: 'bg-rose-50 text-rose-700 ring-rose-600/10',
                    low: 'bg-amber-50 text-amber-700 ring-amber-600/10',
                    healthy:
                      'bg-emerald-50 text-emerald-700 ring-emerald-600/10',
                  };

                  const statusLabel: Record<string, string> = {
                    inactive: 'Inactive',
                    out: 'Out of stock',
                    low: 'Low stock',
                    healthy: 'In stock',
                  };

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors hover:bg-slate-50/80 ${
                        inactive ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="table-mono whitespace-nowrap text-slate-500">
                        {item.sku}
                      </td>

                      <td className="min-w-48">
                        <div className="sinhala text-sm font-semibold text-slate-900">
                          {item.nameSi}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {item.nameEn}
                        </div>
                      </td>

                      <td className="table-num whitespace-nowrap text-slate-600">
                        <span className="text-xs text-slate-400">Rs </span>
                        {formatMoney(item.costPrice)}
                      </td>

                      {/* NEW: market price column with discount badge */}
                      <td className="table-num whitespace-nowrap text-slate-600">
                        {item.marketPrice == null || item.marketPrice === '' ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <span>
                              <span className="text-xs text-slate-400">Rs </span>
                              {formatMoney(item.marketPrice)}
                            </span>
                            {discount !== null && (
                              <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/10">
                                -{discount}%
                              </span>
                            )}
                          </span>
                        )}
                      </td>

                      <td className="table-num whitespace-nowrap">
                        <span className="text-xs text-slate-400">Rs </span>
                        <span className="font-semibold text-slate-900">
                          {formatMoney(item.sellingPrice)}
                        </span>
                      </td>

                      <td className="table-num whitespace-nowrap">
                        <span
                          className={`font-semibold tabular-nums ${
                            inactive
                              ? 'text-slate-500'
                              : stock <= 0
                                ? 'text-rose-600'
                                : stock <= threshold
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                          }`}
                        >
                          {stock.toLocaleString()}
                        </span>
                        <div className="mt-0.5 text-left text-[11px] text-slate-400">
                          Alert at {threshold}
                        </div>
                      </td>

                      <td>
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusClasses[status]}`}
                        >
                          {statusLabel[status]}
                        </span>
                      </td>

                      <td>
                        <span className={`inline-flex whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium ${item.studentBillingEnabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                          {item.studentBillingEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>

                      {canEditItems && (
                        <td className="text-right">
                          <div className="flex justify-end gap-1">
                            {inactive && (
                              <button
                                type="button"
                                className="btn-ghost btn-sm whitespace-nowrap text-emerald-700 hover:bg-emerald-50"
                                onClick={() => void reactivate(item)}
                              >
                                Reactivate
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-ghost btn-sm"
                              onClick={() => openEdit(item)}
                            >
                              Edit
                            </button>
                            {!inactive && (
                                <button
                                  type="button"
                                  className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50"
                                  onClick={() => setDeleteTarget(item)}
                                  title="Deactivate item"
                                  aria-label={`Deactivate ${item.nameEn}`}
                                >
                                  <IconTrash size={14} />
                                </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Compact edit modal */}
      <Modal
        open={!!editTarget}
        onClose={closeEdit}
        title="Edit item"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={closeEdit}
              disabled={editSaving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary justify-center"
              onClick={() => void submitEdit()}
              disabled={editSaving}
            >
              {editSaving ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        {editTarget && (
          <form onSubmit={submitEdit} className="space-y-3">
            <div>
              <label htmlFor="edit-sku" className="form-label">
                SKU
              </label>
              <input
                id="edit-sku"
                className="form-input bg-slate-50 text-slate-500"
                value={editTarget.sku}
                disabled
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-name-si" className="form-label">
                  Sinhala name
                </label>
                <input
                  id="edit-name-si"
                  className="form-input sinhala"
                  value={editForm.nameSi}
                  onChange={(e) =>
                    setEditForm((current) => ({
                      ...current,
                      nameSi: e.target.value,
                    }))
                  }
                  maxLength={200}
                  required
                />
              </div>

              <div>
                <label htmlFor="edit-name-en" className="form-label">
                  English name
                </label>
                <input
                  id="edit-name-en"
                  className="form-input"
                  value={editForm.nameEn}
                  onChange={(e) =>
                    setEditForm((current) => ({
                      ...current,
                      nameEn: e.target.value,
                    }))
                  }
                  maxLength={200}
                  required
                />
              </div>

              <div>
                <label htmlFor="edit-cost" className="form-label">
                  Cost price (LKR)
                </label>
                <input
                  id="edit-cost"
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  className="form-input"
                  value={editForm.costPrice}
                  onChange={(e) =>
                    setEditForm((current) => ({
                      ...current,
                      costPrice: e.target.value,
                    }))
                  }
                  required
                />
              </div>

              {/* NEW: market price in edit modal */}
              <div>
                <label htmlFor="edit-market" className="form-label">
                  Market price (LKR)
                </label>
                <input
                  id="edit-market"
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  className="form-input"
                  value={editForm.marketPrice}
                  onChange={(e) =>
                    setEditForm((current) => ({
                      ...current,
                      marketPrice: e.target.value,
                    }))
                  }
                  placeholder="Leave empty if unknown"
                />
              </div>

              <div>
                <label htmlFor="edit-selling" className="form-label">
                  Selling price (LKR)
                </label>
                <input
                  id="edit-selling"
                  type="number"
                  min="0"
                  max={MAX_PRICE}
                  step="0.01"
                  className="form-input"
                  value={editForm.sellingPrice}
                  onChange={(e) =>
                    setEditForm((current) => ({
                      ...current,
                      sellingPrice: e.target.value,
                    }))
                  }
                  required
                />
              </div>

              <div>
                <label htmlFor="edit-threshold" className="form-label">
                  Low-stock alert at
                </label>
                <input
                  id="edit-threshold"
                  type="number"
                  min="0"
                  max={MAX_INVENTORY_INTEGER}
                  step="1"
                  className="form-input"
                  value={editForm.lowStockThreshold}
                  onChange={(e) =>
                    setEditForm((current) => ({
                      ...current,
                      lowStockThreshold: e.target.value,
                    }))
                  }
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label htmlFor="edit-active" className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
                <input
                  id="edit-active"
                  type="checkbox"
                  checked={editForm.isActive}
                  onChange={(event) => setEditForm((current) => ({ ...current, isActive: event.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">Active item</span>
                  <span className="mt-1 block text-xs text-slate-500">Inactive items are unavailable in new sales.</span>
                </span>
              </label>
              <label htmlFor="edit-student-billing" className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
                <input
                  id="edit-student-billing"
                  type="checkbox"
                  checked={editForm.studentBillingEnabled}
                  onChange={(event) => setEditForm((current) => ({ ...current, studentBillingEnabled: event.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">Available for Student Billing</span>
                  <span className="mt-1 block text-xs text-slate-500">This does not affect Others Billing.</span>
                </span>
              </label>
            </div>

            <p className="text-xs text-slate-500">
              Current stock: {editTarget.inventory?.quantity ?? 0} units
            </p>

            {editErr && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {editErr}
              </div>
            )}
          </form>
        )}
      </Modal>

      {/* Deactivate confirmation */}
      <Modal
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Deactivate item?"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger justify-center"
              onClick={() => void submitDelete()}
              disabled={deleting}
            >
              {deleting ? 'Deactivating…' : 'Deactivate'}
            </button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-600">
              This item will no longer be available for new sales. You can
              reactivate it later.
            </p>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="sinhala font-semibold text-slate-900">
                {deleteTarget.nameSi}
              </div>
              <div className="mt-0.5 text-slate-500">
                {deleteTarget.nameEn}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                <span className="font-mono text-slate-500">
                  {deleteTarget.sku}
                </span>
                <span className="text-slate-600">
                  Stock:{' '}
                  <strong>
                    {deleteTarget.inventory?.quantity ?? 0}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

