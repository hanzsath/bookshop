import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import './ItemsPage.css';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import {
  IconPlus,
  IconBox,
  IconSearch,
  IconWarning,
  IconTrash,
  IconCheck,
  IconPackage,
  IconX,
  IconDownload,
} from '../components/icons';
import { useToast } from '../components/ui/Toast';
import { DEFAULT_ITEM_COLOR } from '../lib/item-colors';
import { hasPermission } from '../lib/permissions';
import {
  ITEM_PDF_EXPORT_COLUMNS,
  buildItemPdfExportRequest,
  mayExportItemPdf,
  toggleItemPdfColumn,
  type ItemPdfColumn,
} from '../lib/item-pdf-export';

interface Item {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: string;
  marketPrice: string | null;   // NEW (nullable per DB)
  sellingPrice: string;
  colorCode: string | null;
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
  colorCode: string;
  openingStock: string;
  lowStockThreshold: string;
  isActive: boolean;
  studentBillingEnabled: boolean;
};

type EditForm = {
  sku: string;
  nameEn: string;
  nameSi: string;
  costPrice: string;
  marketPrice: string;          // NEW
  sellingPrice: string;
  colorCode: string;
  lowStockThreshold: string;
  isActive: boolean;
  studentBillingEnabled: boolean;
};

type ActiveFilter = 'active' | 'inactive' | 'all';
type BillingFilter = 'all' | 'enabled' | 'disabled';
type StockFilter = 'all' | 'low' | 'out';

const MAX_PRICE = 9999999999.99;
const MAX_INVENTORY_INTEGER = 2147483647;

const initialForm: ItemForm = {
  sku: '',
  nameEn: '',
  nameSi: '',
  costPrice: '',
  marketPrice: '',              // NEW — empty = no MRP
  sellingPrice: '',
  colorCode: '',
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
  const failure = error && typeof error === 'object'
    ? error as { status?: unknown; message?: unknown }
    : {};

  if (failure.status === 403) return 'You do not have permission to manage items.';
  if (
    failure.status === 409 &&
    typeof failure.message === 'string' &&
    /sku already exists/i.test(failure.message)
  ) {
    return 'That SKU is already in use. Choose a different SKU.';
  }
  if (failure.status === 400) return 'Please check the item details and try again.';
  return fallback;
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

function ColorFields({
  idPrefix,
  colorCode,
  onChange,
}: {
  idPrefix: string;
  colorCode: string;
  onChange: (value: string) => void;
}) {
  const label = idPrefix === 'item' ? 'Item' : 'Edit item';

  return (
    <div className="space-y-2">
      <p className="text-xs leading-5 text-slate-500">
        Used as the item's background in the bill selector. Leave empty to use the shared default.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`${idPrefix}-color-picker`} className="form-label">Colour</label>
          <input
            id={`${idPrefix}-color-picker`}
            aria-label="Choose item background colour"
            type="color"
            value={colorCode || DEFAULT_ITEM_COLOR}
            onChange={(event) => onChange(event.target.value)}
            className="h-11 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-1 transition-shadow focus-visible:ring-2 focus-visible:ring-brand-500/30"
          />
        </div>
        <div className="min-w-0 flex-1 sm:max-w-48">
          <label htmlFor={`${idPrefix}-color-code`} className="form-label">Hex colour</label>
          <input
            id={`${idPrefix}-color-code`}
            className="form-input font-mono uppercase"
            value={colorCode}
            onChange={(event) => onChange(event.target.value)}
            placeholder="#RRGGBB"
            maxLength={7}
          />
        </div>
        <button
          type="button"
          className="btn-secondary self-end"
          onClick={() => onChange('')}
        >
          Reset to default
        </button>
        <div className="flex items-center gap-2 self-end pb-1 text-xs text-slate-500">
          <span
            className="h-7 w-7 rounded-md border border-slate-200 shadow-inner"
            style={{ backgroundColor: colorCode || DEFAULT_ITEM_COLOR }}
            aria-label={`${label} colour preview`}
            role="img"
          />
          <span>Preview</span>
        </div>
      </div>
      <p className="text-xs text-slate-400">Shared default: {DEFAULT_ITEM_COLOR}</p>
    </div>
  );
}

function ItemStatusField({
  idPrefix,
  isActive,
  onActiveChange,
}: {
  idPrefix: string;
  isActive: boolean;
  onActiveChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={`${idPrefix}-active`} className="availability-option max-w-xl">
      <input
        id={`${idPrefix}-active`}
        type="checkbox"
        checked={isActive}
        onChange={(event) => onActiveChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
      />
      <span>
        <span className="block text-sm font-medium text-slate-800">Active item</span>
        <span className="mt-1 block text-xs leading-5 text-slate-500">Inactive items are unavailable in new sales.</span>
      </span>
    </label>
  );
}

function StudentBillingField({
  idPrefix,
  enabled,
  onChange,
}: {
  idPrefix: string;
  enabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={`${idPrefix}-student-billing`} className="availability-option max-w-xl">
      <input
        id={`${idPrefix}-student-billing`}
        type="checkbox"
        checked={enabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
      />
      <span>
        <span className="block text-sm font-medium text-slate-800">Available for Student Billing</span>
        <span className="mt-1 block text-xs leading-5 text-slate-500">Disabled items stay in this catalogue and can still be used by other billing workflows.</span>
      </span>
    </label>
  );
}

function FormSection({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 border-t border-slate-100 pt-4 first:border-0 first:pt-0">
      <div className="flex items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-800">{number}</span>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      </div>
      {children}
    </section>
  );
}

export default function ItemsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canEditItems = hasPermission(user, 'items:edit');
  const isSuperadmin = mayExportItemPdf(user?.role);

  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState<ItemForm>({ ...initialForm });
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('active');
  const [billingFilter, setBillingFilter] = useState<BillingFilter>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportColumns, setExportColumns] = useState<ItemPdfColumn[]>(ITEM_PDF_EXPORT_COLUMNS.map(({ id }) => id));
  const [exportScope, setExportScope] = useState<'all' | 'matching'>('all');
  const [exportOrientation, setExportOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [includeCompanyHeader, setIncludeCompanyHeader] = useState(true);
  const [includeGeneratedAt, setIncludeGeneratedAt] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [editTarget, setEditTarget] = useState<Item | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    sku: '',
    nameEn: '',
    nameSi: '',
    costPrice: '',
    marketPrice: '',            // NEW
    sellingPrice: '',
    colorCode: '',
    lowStockThreshold: '10',
    isActive: true,
    studentBillingEnabled: true,
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadItems(signal?: AbortSignal) {
    setLoading(true);
    setLoadError(null);

    try {
      const result = await api.get<Item[]>('/items?includeInactive=true', { signal });
      if (!signal?.aborted) setItems(Array.isArray(result) ? result : []);
    } catch (error: unknown) {
      if (!signal?.aborted) setLoadError(errorMessage(error, 'Unable to load items.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadItems(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateField(field: keyof ItemForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErr(null);
  }

  function updateItemBoolean(field: 'isActive' | 'studentBillingEnabled', value: boolean) {
    setForm((current) => ({ ...current, [field]: value }));
    setErr(null);
  }

  function updateEditField(field: keyof EditForm, value: string | boolean) {
    setEditForm((current) => ({ ...current, [field]: value }));
    setEditErr(null);
  }

  function closeAddModal() {
    if (saving) return;
    setShowAddModal(false);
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

    if (form.colorCode !== '' && !/^#[0-9A-Fa-f]{6}$/.test(form.colorCode)) {
      setErr('Enter a valid six-digit hex colour code.');
      return;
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
        colorCode: form.colorCode || null,
        openingStock,
        lowStockThreshold: threshold,
        isActive: form.isActive,
        studentBillingEnabled: form.studentBillingEnabled,
      });

      const createdInactive = !form.isActive;
      setForm({ ...initialForm });
      setShowAddModal(false);
      setQ('');
      setBillingFilter('all');
      setStockFilter('all');
      setActiveFilter(createdInactive ? 'inactive' : 'active');
      await loadItems();
      toast.success('Item added successfully.');
    } catch (error: unknown) {
      const message = errorMessage(error, 'Failed to add item.');
      setErr(message);
    } finally {
      setSaving(false);
    }
  }

  // Edit item
  function openEdit(item: Item) {
    setEditTarget(item);
    setEditForm({
      sku: item.sku,
      nameEn: item.nameEn,
      nameSi: item.nameSi,
      costPrice: String(item.costPrice),
      marketPrice:
        item.marketPrice == null ? '' : String(item.marketPrice),  // NEW
      sellingPrice: String(item.sellingPrice),
      colorCode: item.colorCode ?? '',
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

    if (!editForm.sku.trim()) {
      setEditErr('SKU is required.');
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

    if (editForm.colorCode !== '' && !/^#[0-9A-Fa-f]{6}$/.test(editForm.colorCode)) {
      setEditErr('Enter a valid six-digit hex colour code.');
      return;
    }

    if (!Number.isInteger(threshold) || threshold < 0 || threshold > MAX_INVENTORY_INTEGER) {
      setEditErr('Low-stock threshold must be a whole number from 0 to 2,147,483,647.');
      return;
    }

    setEditSaving(true);

    try {
      await api.patch(`/items/${editTarget.id}`, {
        sku: editForm.sku.trim(),
        nameEn: editForm.nameEn.trim(),
        nameSi: editForm.nameSi.trim(),
        costPrice: cost,
        marketPrice,               // NEW (null clears)
        sellingPrice: selling,
        colorCode: editForm.colorCode || null,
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

  function clearFilters() {
    setQ('');
    setActiveFilter('active');
    setBillingFilter('all');
    setStockFilter('all');
  }

  async function exportItemsPdf() {
    if (!isSuperadmin || exportingPdf || exportColumns.length === 0) return;
    setExportingPdf(true);
    try {
      const response = await fetch('/api/items/export/pdf', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildItemPdfExportRequest({
          columns: exportColumns,
          scope: exportScope,
          q: q.trim(),
          status: activeFilter,
          billing: billingFilter,
          stock: stockFilter,
          orientation: exportOrientation,
          includeCompanyHeader,
          includeGeneratedAt,
        })),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error || 'PDF export failed.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1]
        || 'items-inventory.pdf';
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      toast.success('Items PDF downloaded.');
      setShowExportModal(false);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  }

  function toggleExportColumn(id: string) {
    setExportColumns((selected) => toggleItemPdfColumn(selected, id as ItemPdfColumn));
  }

  const hasFilters =
    q.trim() !== '' ||
    activeFilter !== 'active' ||
    billingFilter !== 'all' ||
    stockFilter !== 'all';

  // Catalogue search and filters stay local because the full catalogue is already loaded.
  const filtered = useMemo(() => {
    const query = q.trim().toLocaleLowerCase();

    // Natural sorting keeps numeric SKU sequences in the expected order:
    // 1, 2, 3 ... 10 (and PEN-2 before PEN-10).
    const sorted = [...items].sort(
      (a, b) =>
        skuCollator.compare(a.sku, b.sku) ||
        a.nameEn.localeCompare(b.nameEn),
    );

    return sorted.filter((item) => {
      const quantity = item.inventory?.quantity ?? 0;
      const threshold = item.inventory?.lowStockThreshold ?? 10;
      const matchesQuery =
        !query ||
        [item.sku, item.nameEn, item.nameSi].some((value) =>
          value.toLocaleLowerCase().includes(query),
        );
      const matchesActive =
        activeFilter === 'all' ||
        (activeFilter === 'active' && item.isActive) ||
        (activeFilter === 'inactive' && !item.isActive);
      const matchesBilling =
        billingFilter === 'all' ||
        (billingFilter === 'enabled' && item.studentBillingEnabled) ||
        (billingFilter === 'disabled' && !item.studentBillingEnabled);
      const matchesStock =
        stockFilter === 'all' ||
        (stockFilter === 'out' && quantity <= 0) ||
        (stockFilter === 'low' && quantity > 0 && quantity <= threshold);

      return matchesQuery && matchesActive && matchesBilling && matchesStock;
    });
  }, [items, q, activeFilter, billingFilter, stockFilter]);

  const activeCount = items.filter((item) => item.isActive === true).length;
  const inactiveCount = items.filter((item) => item.isActive === false).length;
  const lowStockCount = items.filter((item) => {
    const inventory = item.inventory;
    return Boolean(
      inventory &&
      Number.isFinite(inventory.quantity) &&
      Number.isFinite(inventory.lowStockThreshold) &&
      inventory.quantity > 0 &&
      inventory.quantity <= inventory.lowStockThreshold,
    );
  }).length;

  const summary = [
    { label: 'Total items', value: items.length, icon: IconPackage, tone: 'brand' },
    { label: 'Active items', value: activeCount, icon: IconCheck, tone: 'success' },
    { label: 'Inactive items', value: inactiveCount, icon: IconBox, tone: 'neutral' },
    { label: 'Low stock', value: lowStockCount, icon: IconWarning, tone: 'warning' },
  ];

  return (
    <div className="items-page space-y-5 sm:space-y-6">
      <PageHeader
        title="Item Catalogue"
        subtitle="Manage products, pricing, stock and billing availability."
        actions={isSuperadmin || canEditItems ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isSuperadmin && (
              <button
                type="button"
                className="btn-secondary min-h-10 justify-center"
                onClick={() => setShowExportModal(true)}
              >
                <IconDownload size={16} />
                Export PDF
              </button>
            )}
            {canEditItems && (
              <button
                type="button"
                className="btn-primary min-h-10 justify-center"
                onClick={() => {
                  setForm({ ...initialForm });
                  setErr(null);
                  setShowAddModal(true);
                }}
              >
                <IconPlus size={17} />
                Add Item
              </button>
            )}
          </div>
        ) : undefined}
      />

      <section aria-label="Catalogue summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="items-summary-card">
            <div className={`items-summary-icon items-summary-icon-${tone}`}>
              <Icon size={17} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                {loading ? '—' : value.toLocaleString()}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Catalogue table */}
      <section className="items-table-card card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Catalogue</h2>
            <p className="mt-1 text-sm text-slate-500" aria-live="polite">
              {loading ? 'Loading catalogue…' : `${filtered.length.toLocaleString()} ${filtered.length === 1 ? 'result' : 'results'}`}
            </p>
          </div>

          <div className="items-filter-controls">
            <div className="relative min-w-0">
              <IconSearch
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="form-input min-h-10 pl-9 pr-9"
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
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <IconX size={15} />
                </button>
              )}
            </div>

            <label>
              <span className="sr-only">Item status</span>
              <select
                className="form-input min-h-10"
                aria-label="Filter by item status"
                value={activeFilter}
                onChange={(event) => setActiveFilter(event.target.value as ActiveFilter)}
              >
                <option value="active">Active items</option>
                <option value="inactive">Inactive items</option>
                <option value="all">All statuses</option>
              </select>
            </label>

            <label>
              <span className="sr-only">Student billing availability</span>
              <select
                className="form-input min-h-10"
                aria-label="Filter by Student Billing availability"
                value={billingFilter}
                onChange={(event) => setBillingFilter(event.target.value as BillingFilter)}
              >
                <option value="all">All billing states</option>
                <option value="enabled">Student Billing enabled</option>
                <option value="disabled">Student Billing disabled</option>
              </select>
            </label>

            <label>
              <span className="sr-only">Stock availability</span>
              <select
                className="form-input min-h-10"
                aria-label="Filter by stock availability"
                value={stockFilter}
                onChange={(event) => setStockFilter(event.target.value as StockFilter)}
              >
                <option value="all">All stock</option>
                <option value="low">Low stock</option>
                <option value="out">Out of stock</option>
              </select>
            </label>

            {hasFilters && (
              <button type="button" className="btn-secondary btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            )}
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
              <p className="items-load-error text-sm">{loadError}</p>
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
            title={hasFilters ? 'No items match these filters' : items.length ? 'No active items' : 'No items yet'}
            description={hasFilters ? 'Adjust the search or filters to see more items.' : items.length ? 'The catalogue contains only inactive items.' : 'Add an item to start building the catalogue.'}
            action={hasFilters ? (
              <button type="button" className="btn-secondary btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            ) : items.length ? (
              <button type="button" className="btn-secondary btn-sm" onClick={() => setActiveFilter('all')}>
                Show all statuses
              </button>
            ) : undefined}
          />
        ) : (
          <div className="items-table-scroll overflow-x-auto">
            <table className="table-base min-w-[1160px]">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Item</th>
                  <th className="table-num">Cost (LKR)</th>
                  <th className="table-num">Market (LKR)</th>
                  <th className="table-num">Selling (LKR)</th>
                  <th className="table-num">Available stock</th>
                  <th>Student billing</th>
                  <th>Status</th>
                  {canEditItems && <th className="w-36 text-right">Actions</th>}
                </tr>
              </thead>

              <tbody>
                {filtered.map((item) => {
                  const inactive = item.isActive === false;
                  const discount = discountPercent(item);
                  const stockQuantity = Number(item.inventory?.quantity ?? 0);
                  const lowStockThreshold = item.inventory?.lowStockThreshold ?? 10;
                  const stockStatus = stockQuantity <= 0
                    ? 'out'
                    : stockQuantity <= lowStockThreshold
                      ? 'low'
                      : 'ok';

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors hover:bg-brand-50/50 ${
                        inactive ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="table-mono whitespace-nowrap text-slate-500">
                        {item.sku}
                      </td>

                      <td className="item-name-cell">
                        <div className="sinhala truncate text-sm font-semibold text-slate-900" title={item.nameSi}>
                          {item.nameSi}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-slate-500" title={item.nameEn}>
                          {item.nameEn}
                        </div>
                      </td>

                      <td className="table-num whitespace-nowrap text-slate-600">
                        <span className="text-xs text-slate-400">Rs </span>
                        {formatMoney(item.costPrice)}
                      </td>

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
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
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
                        <div className="flex min-w-[5.5rem] flex-col items-end gap-1">
                          <span className={`items-stock-quantity items-stock-quantity--${stockStatus} tabular-nums`}>
                            {stockQuantity.toLocaleString()}
                          </span>
                          {stockStatus !== 'ok' && (
                            <Badge tone={stockStatus === 'out' ? 'danger' : 'warning'}>
                              {stockStatus === 'out' ? 'Out of stock' : 'Low stock'}
                            </Badge>
                          )}
                        </div>
                      </td>

                      <td>
                        <Badge tone={item.studentBillingEnabled ? 'success' : 'neutral'}>
                          {item.studentBillingEnabled ? 'Enabled' : 'Disabled'}
                        </Badge>
                      </td>

                      <td>
                        <Badge tone={inactive ? 'neutral' : 'success'}>
                          {inactive ? 'Inactive' : 'Active'}
                        </Badge>
                      </td>

                      {canEditItems && (
                        <td className="text-right">
                          <div className="flex flex-wrap justify-end gap-1">
                            {inactive && (
                              <button
                                type="button"
                                className="btn-secondary btn-sm item-reactivate whitespace-nowrap"
                                onClick={() => void reactivate(item)}
                              >
                                Reactivate
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => openEdit(item)}
                            >
                              Edit
                            </button>
                            {!inactive && (
                                <button
                                  type="button"
                                  className="btn-icon item-deactivate h-11 w-11 rounded-lg p-1.5"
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

      <Modal
        open={showExportModal}
        onClose={() => { if (!exportingPdf) setShowExportModal(false); }}
        closeDisabled={exportingPdf}
        size="lg"
        title="Export Items PDF"
        description="Customize the item list and report layout before exporting. Uses the shared catalogue and inventory."
        footer={(
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowExportModal(false)}
              disabled={exportingPdf}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary min-w-36 justify-center"
              onClick={() => void exportItemsPdf()}
              disabled={exportingPdf || exportColumns.length === 0}
            >
              <IconDownload size={16} />
              {exportingPdf ? 'Preparing PDF…' : 'Export PDF'}
            </button>
          </>
        )}
      >
        <div className="items-pdf-export-content">
          <section className="items-pdf-export-section" aria-labelledby="items-pdf-columns-heading">
            <div className="items-pdf-export-section-heading">
              <div>
                <h3 id="items-pdf-columns-heading">Columns</h3>
                <p>{exportColumns.length} of {ITEM_PDF_EXPORT_COLUMNS.length} selected</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setExportColumns(ITEM_PDF_EXPORT_COLUMNS.map(({ id }) => id))}
                >Select All</button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setExportColumns([])}
                >Clear All</button>
              </div>
            </div>
            <div className="items-pdf-export-columns">
              {ITEM_PDF_EXPORT_COLUMNS.map(({ id, label }) => (
                <label key={id} className="items-pdf-export-column">
                  <input
                    type="checkbox"
                    checked={exportColumns.includes(id)}
                    onChange={() => toggleExportColumn(id)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {exportColumns.length === 0 && (
              <p className="items-pdf-export-hint" role="status">Select at least one column to export.</p>
            )}
          </section>

          <section className="items-pdf-export-section" aria-labelledby="items-pdf-scope-heading">
            <div className="items-pdf-export-section-heading">
              <div>
                <h3 id="items-pdf-scope-heading">Items to include</h3>
                <p>Exports use the global item catalogue and stock balance.</p>
              </div>
            </div>
            <div className="items-pdf-export-options">
              <label className="items-pdf-export-option">
                <input type="radio" name="item-pdf-scope" checked={exportScope === 'all'} onChange={() => setExportScope('all')} />
                <span><strong>All items in the catalogue</strong><small>Include active and inactive items.</small></span>
              </label>
              <label className="items-pdf-export-option">
                <input type="radio" name="item-pdf-scope" checked={exportScope === 'matching'} onChange={() => setExportScope('matching')} />
                <span><strong>Only items matching current search and filters</strong><small>Includes all matches, across the full catalogue.</small></span>
              </label>
            </div>
          </section>

          <section className="items-pdf-export-section" aria-labelledby="items-pdf-layout-heading">
            <div className="items-pdf-export-section-heading">
              <div>
                <h3 id="items-pdf-layout-heading">Page layout</h3>
                <p>A4 paper size</p>
              </div>
            </div>
            <div className="items-pdf-export-options items-pdf-export-options--inline">
              <label className="items-pdf-export-option">
                <input type="radio" name="item-pdf-orientation" checked={exportOrientation === 'landscape'} onChange={() => setExportOrientation('landscape')} />
                <span><strong>Landscape</strong></span>
              </label>
              <label className="items-pdf-export-option">
                <input type="radio" name="item-pdf-orientation" checked={exportOrientation === 'portrait'} onChange={() => setExportOrientation('portrait')} />
                <span><strong>Portrait</strong></span>
              </label>
            </div>
          </section>

          <section className="items-pdf-export-extra" aria-label="Additional report options">
            <label>
              <input type="checkbox" checked={includeCompanyHeader} onChange={(event) => setIncludeCompanyHeader(event.target.checked)} />
              <span>Include business-branded header</span>
            </label>
            <label>
              <input type="checkbox" checked={includeGeneratedAt} onChange={(event) => setIncludeGeneratedAt(event.target.checked)} />
              <span>Include generated date and time</span>
            </label>
          </section>
        </div>
      </Modal>

      <Modal
        open={showAddModal}
        onClose={closeAddModal}
        closeDisabled={saving}
        size="xl"
        title="Add item"
        description="Add a product to your catalogue and configure its pricing, stock and availability."
        footer={(
          <>
            <button type="button" className="btn-secondary" onClick={closeAddModal} disabled={saving}>
              Cancel
            </button>
            <button
              type="submit"
              form="add-item-form"
              disabled={saving}
              className="btn-primary min-w-32 justify-center"
            >
              <IconPlus size={16} />
              {saving ? 'Adding…' : 'Add Item'}
            </button>
          </>
        )}
      >
        <form id="add-item-form" onSubmit={submit} className="space-y-5">
          <FormSection number="01" title="Basic information">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="item-sku" className="form-label">SKU <span className="item-required">*</span></label>
                <input id="item-sku" className="form-input" value={form.sku} onChange={(event) => updateField('sku', event.target.value)} placeholder="e.g. PEN-001" autoComplete="off" required maxLength={60} />
              </div>
              <div>
                <label htmlFor="item-name-si" className="form-label">Sinhala name <span className="item-required">*</span></label>
                <input id="item-name-si" className="form-input sinhala" value={form.nameSi} onChange={(event) => updateField('nameSi', event.target.value)} placeholder="භාණ්ඩයේ නම" required maxLength={200} />
              </div>
              <div>
                <label htmlFor="item-name-en" className="form-label">English name <span className="item-required">*</span></label>
                <input id="item-name-en" className="form-input" value={form.nameEn} onChange={(event) => updateField('nameEn', event.target.value)} placeholder="Item name" required maxLength={200} />
              </div>
            </div>
          </FormSection>

          <FormSection number="02" title="Pricing">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="item-cost" className="form-label">Cost price (LKR) <span className="item-required">*</span></label>
                <input id="item-cost" className="form-input" type="number" min="0" max={MAX_PRICE} step="0.01" value={form.costPrice} onChange={(event) => updateField('costPrice', event.target.value)} placeholder="0.00" required />
              </div>
              <div>
                <label htmlFor="item-market" className="form-label">Market price (LKR)</label>
                <input id="item-market" className="form-input" type="number" min="0" max={MAX_PRICE} step="0.01" value={form.marketPrice} onChange={(event) => updateField('marketPrice', event.target.value)} placeholder="Optional" />
                <p className="form-hint">Leave empty if the market price is unknown.</p>
              </div>
              <div>
                <label htmlFor="item-selling" className="form-label">Selling price (LKR) <span className="item-required">*</span></label>
                <input id="item-selling" className="form-input" type="number" min="0" max={MAX_PRICE} step="0.01" value={form.sellingPrice} onChange={(event) => updateField('sellingPrice', event.target.value)} placeholder="0.00" required />
              </div>
            </div>
          </FormSection>

          <FormSection number="03" title="Appearance">
            <ColorFields idPrefix="item" colorCode={form.colorCode} onChange={(value) => updateField('colorCode', value)} />
          </FormSection>

          <FormSection number="04" title="Inventory">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="item-opening-stock" className="form-label">Opening stock quantity</label>
                <input id="item-opening-stock" className="form-input" type="number" min="0" max={MAX_INVENTORY_INTEGER} step="1" value={form.openingStock} onChange={(event) => updateField('openingStock', event.target.value)} required />
              </div>
              <div>
                <label htmlFor="item-threshold" className="form-label">Low-stock threshold</label>
                <input id="item-threshold" className="form-input" type="number" min="0" max={MAX_INVENTORY_INTEGER} step="1" value={form.lowStockThreshold} onChange={(event) => updateField('lowStockThreshold', event.target.value)} required />
                <p className="form-hint">Alert when available stock reaches this quantity.</p>
              </div>
            </div>
          </FormSection>

          <FormSection number="05" title="Billing availability">
            <StudentBillingField
              idPrefix="item"
              enabled={form.studentBillingEnabled}
              onChange={(checked) => updateItemBoolean('studentBillingEnabled', checked)}
            />
          </FormSection>

          <FormSection number="06" title="Status">
            <ItemStatusField
              idPrefix="item"
              isActive={form.isActive}
              onActiveChange={(checked) => updateItemBoolean('isActive', checked)}
            />
          </FormSection>

          {err && (
            <div role="alert" className="items-inline-error flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm">
              <IconWarning size={17} className="mt-0.5 shrink-0" />
              <span>{err}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Compact edit modal */}
      <Modal
        open={!!editTarget}
        onClose={closeEdit}
        closeDisabled={editSaving}
        size="xl"
        title="Edit item"
        description="Update product details, pricing, stock alerts and billing availability."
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
          <form onSubmit={submitEdit} className="space-y-5">
            <FormSection number="01" title="Basic information">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="edit-sku" className="form-label">SKU</label>
                  <input
                    id="edit-sku"
                    className="form-input"
                    value={editForm.sku}
                    onChange={(event) => updateEditField('sku', event.target.value)}
                    maxLength={60}
                    autoComplete="off"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="edit-name-si" className="form-label">Sinhala name</label>
                  <input
                    id="edit-name-si"
                    className="form-input sinhala"
                    value={editForm.nameSi}
                    onChange={(event) => updateEditField('nameSi', event.target.value)}
                    maxLength={200}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="edit-name-en" className="form-label">English name</label>
                  <input
                    id="edit-name-en"
                    className="form-input"
                    value={editForm.nameEn}
                    onChange={(event) => updateEditField('nameEn', event.target.value)}
                    maxLength={200}
                    required
                  />
                </div>
              </div>
            </FormSection>

            <FormSection number="02" title="Pricing">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="edit-cost" className="form-label">Cost price (LKR)</label>
                  <input
                    id="edit-cost"
                    type="number"
                    min="0"
                    max={MAX_PRICE}
                    step="0.01"
                    className="form-input"
                    value={editForm.costPrice}
                    onChange={(event) => updateEditField('costPrice', event.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="edit-market" className="form-label">Market price (LKR)</label>
                  <input
                    id="edit-market"
                    type="number"
                    min="0"
                    max={MAX_PRICE}
                    step="0.01"
                    className="form-input"
                    value={editForm.marketPrice}
                    onChange={(event) => updateEditField('marketPrice', event.target.value)}
                    placeholder="Leave empty if unknown"
                  />
                </div>
                <div>
                  <label htmlFor="edit-selling" className="form-label">Selling price (LKR)</label>
                  <input
                    id="edit-selling"
                    type="number"
                    min="0"
                    max={MAX_PRICE}
                    step="0.01"
                    className="form-input"
                    value={editForm.sellingPrice}
                    onChange={(event) => updateEditField('sellingPrice', event.target.value)}
                    required
                  />
                </div>
              </div>
            </FormSection>

            <FormSection number="03" title="Appearance">
              <ColorFields
                idPrefix="edit-item"
                colorCode={editForm.colorCode}
                onChange={(value) => updateEditField('colorCode', value)}
              />
            </FormSection>

            <FormSection number="04" title="Inventory">
              <div className="max-w-sm">
                <label htmlFor="edit-threshold" className="form-label">Low-stock alert at</label>
                <input
                  id="edit-threshold"
                  type="number"
                  min="0"
                  max={MAX_INVENTORY_INTEGER}
                  step="1"
                  className="form-input"
                  value={editForm.lowStockThreshold}
                  onChange={(event) => updateEditField('lowStockThreshold', event.target.value)}
                  required
                />
              </div>
            </FormSection>

            <FormSection number="05" title="Billing availability">
              <StudentBillingField
                idPrefix="edit-item"
                enabled={editForm.studentBillingEnabled}
                onChange={(checked) => updateEditField('studentBillingEnabled', checked)}
              />
            </FormSection>

            <FormSection number="06" title="Status">
              <ItemStatusField
                idPrefix="edit-item"
                isActive={editForm.isActive}
                onActiveChange={(checked) => updateEditField('isActive', checked)}
              />
            </FormSection>

            {editErr && (
              <div
                role="alert"
                className="items-inline-error rounded-xl border px-3 py-2 text-sm"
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
        closeDisabled={deleting}
        title="Deactivate item?"
        description="The item will no longer be available for new sales."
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
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <IconWarning size={18} className="mt-0.5 shrink-0 text-amber-700" />
              <p className="leading-5">
                Deactivation prevents this item from being used in new sales. You can reactivate it later.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <div className="sinhala font-semibold text-slate-900">
                {deleteTarget.nameSi}
              </div>
              <div className="mt-0.5 text-slate-500">
                {deleteTarget.nameEn}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-xs">
                <span className="font-mono text-slate-500">
                  {deleteTarget.sku}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

