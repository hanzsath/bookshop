import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../lib/api';
import './NewSalePage.css';
import { DEFAULT_ITEM_COLOR, getItemTextColor } from '../lib/item-colors';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import { companyColor, initials } from '../lib/companyColor';
import { getStudentDisplayName } from '../lib/student-name';
import PageHeader from '../components/ui/PageHeader';
import {
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
  IconWarning,
  IconUsers,
  IconCheck,
  IconPackage,
  IconReceipt,
  IconUser,
} from '../components/icons';
import { useToast } from '../components/ui/Toast';
import {
  calculateSubtotalCents,
  formatCents,
  isValidPackingCharge,
  isValidSaleQuantity,
  parseMoneyToCents,
} from '../lib/sale-money';

interface Student {
  id: string;
  studentNumber: string;
  barcode: string | null;
  fullName: string;
  phone?: string;
}

interface Item {
  id: string;
  sku: string;
  nameSi: string;
  nameEn: string;
  sellingPrice: string;
  colorCode: string | null;
  isActive: boolean;
  studentBillingEnabled: boolean;
  inventory?: {
    quantity: number;
    lowStockThreshold: number;
  };
}

interface StockShortage {
  itemId: string;
  nameSi: string;
  available: number;
  requested: number;
}

type StudentMode = 'new' | 'existing';

function getCreateError(reason: unknown): string {
  const failure = reason && typeof reason === 'object'
    ? reason as { status?: unknown; message?: unknown }
    : {};

  if (failure.status === 403) {
    return 'You do not have permission to create a sale for this company.';
  }
  if (
    failure.status === 409 &&
    typeof failure.message === 'string' &&
    /student number or barcode already exists/i.test(failure.message)
  ) {
    return 'That student number or barcode is already in use for this company.';
  }
  if (failure.status === 400) {
    return 'Please check the sale details and try again.';
  }
  return 'Unable to create the sale. Please try again.';
}

export default function NewSalePage() {
  const { active, loading } = useCompany();
  const { user } = useAuth();
  const toast = useToast();
  const canOverrideStock = user?.role === 'admin' || user?.role === 'superadmin';

  const studentSearchRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<StudentMode>('new');

  const [newStudent, setNewStudent] = useState({
    studentNumber: '',
    barcode: '',
    fullName: '',
    phone: '',
    email: '',
    address: '',
  });

  const [existingSearch, setExistingSearch] = useState('');
  const [existingResults, setExistingResults] = useState<Student[]>([]);
  const [existingSelected, setExistingSelected] =
    useState<Student | null>(null);
  const [studentSearchLoading, setStudentSearchLoading] = useState(false);

  const [items, setItems] = useState<Item[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState(false);
  const [itemQuery, setItemQuery] = useState('');

  const [itemView, setItemView] = useState<'grid' | 'list'>('grid');
  const [itemsPerRow, setItemsPerRow] = useState<2 | 4 | 6 | 8>(4);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [preferencesDirty, setPreferencesDirty] = useState(false);

  const catalogueGridClass =
    itemView === 'list'
      ? 'grid-cols-1'
      : itemsPerRow === 2
        ? 'grid-cols-2'
        : itemsPerRow === 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : itemsPerRow === 6
          ? 'grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6'
          : 'grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8';

  const [selectedItemSnapshots, setSelectedItemSnapshots] =
    useState<Record<string, Item>>({});
  const [invalidSelectedItems, setInvalidSelectedItems] =
    useState<Record<string, string>>({});
  const [stockRefreshPending, setStockRefreshPending] = useState(false);
  const [stockRefreshError, setStockRefreshError] = useState<string | null>(null);

  const [lines, setLines] = useState<Record<string, number>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdSale, setCreatedSale] = useState<{ id: string; saleNumber: string } | null>(null);
  const [studentAttempted, setStudentAttempted] = useState(false);
  const [stockWarning, setStockWarning] = useState<StockShortage[]>([]);
  const [overrideReason, setOverrideReason] = useState('');

  const [packingCharge, setPackingCharge] = useState('0.00');

  // --------------------------------------------------
  // Load items
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function loadItems() {
      setItemsLoading(true);
      setItemsError(false);

      try {
        const result = await api.get<Item[]>('/items');

        if (!cancelled) {
          setItems(result);
        }
      } catch {
        if (!cancelled) {
          setItemsError(true);
        }
      } finally {
        if (!cancelled) {
          setItemsLoading(false);
        }
      }
    }

    void loadItems();

    return () => {
      cancelled = true;
    };
  }, []);

  // --------------------------------------------------
  // Load authenticated user's New Sale catalogue preferences
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function loadPreferences() {
      try {
        const preferences = await api.get<{
          itemView: 'grid' | 'list';
          itemsPerRow: 2 | 4 | 6 | 8;
        }>('/settings/preferences');

        if (!cancelled) {
          setItemView(preferences.itemView);
          setItemsPerRow(preferences.itemsPerRow);
        }
      } catch {
        // Keep the safe local defaults if preferences cannot be loaded.
      } finally {
        if (!cancelled) {
          setPreferencesLoaded(true);
        }
      }
    }

    void loadPreferences();

    return () => {
      cancelled = true;
    };
  }, []);

  // Save only after the user changes a preference.
  useEffect(() => {
    if (!preferencesLoaded || !preferencesDirty) {
      return;
    }

    const preferences = { itemView, itemsPerRow };

    const timeout = window.setTimeout(() => {
      void api.patch('/settings/preferences', preferences).catch(() => {
        toast.error('Unable to save catalogue preferences.');
      });
    }, 450);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [
    itemView,
    itemsPerRow,
    preferencesLoaded,
    preferencesDirty,
    toast,
  ]);

  // --------------------------------------------------
  // Company changes
  // --------------------------------------------------

  useEffect(() => {
    setExistingSelected(null);
    setExistingSearch('');
    setExistingResults([]);
    setStudentSearchLoading(false);
    setErr(null);
    setStudentAttempted(false);
    setStockWarning([]);
    setOverrideReason('');

    const defaultPacking =
      active?.packingChargeEnabled && active.packingCharge != null
        ? formatCents(parseMoneyToCents(active.packingCharge))
        : '0.00';

    setPackingCharge(defaultPacking);
  }, [
    active?.id,
    active?.packingChargeEnabled,
    active?.packingCharge,
  ]);

  // --------------------------------------------------
  // Student search
  // --------------------------------------------------

  useEffect(() => {
    const query = existingSearch.trim();

    if (mode !== 'existing' || !active || query.length === 0) {
      setExistingResults([]);
      setStudentSearchLoading(false);
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setStudentSearchLoading(true);

      try {
        const result = await api.get<{ items: Student[] }>(
          `/students?companyId=${encodeURIComponent(active.id)}&q=${encodeURIComponent(query)}&limit=10`,
        );

        if (!cancelled) {
          setExistingResults(result.items);
        }
      } catch {
        if (!cancelled) {
          setExistingResults([]);
        }
      } finally {
        if (!cancelled) {
          setStudentSearchLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [existingSearch, mode, active?.id]);

  // --------------------------------------------------
  // Derived values
  // --------------------------------------------------
  const filteredItems = useMemo(() => {
    const query = itemQuery.trim().toLocaleLowerCase();

    const eligibleItems = items.filter(
      (item) => item.isActive && item.studentBillingEnabled,
    );
    const matches = !query
      ? eligibleItems
      : eligibleItems.filter(
          (item) =>
            item.sku.toLocaleLowerCase().includes(query) ||
            item.nameSi.toLocaleLowerCase().includes(query) ||
            item.nameEn.toLocaleLowerCase().includes(query),
        );

    return [...matches]
      .sort((a, b) =>
        a.sku.localeCompare(b.sku, undefined, {
          numeric: true,
          sensitivity: 'base',
        }),
      )
      .slice(0, 12);
  }, [items, itemQuery]);

  function selectedItemIssue(itemId: string): string | null {
    const storedIssue = invalidSelectedItems[itemId];
    if (storedIssue) return storedIssue;

    const item = items.find((candidate) => candidate.id === itemId)
      ?? selectedItemSnapshots[itemId];
    if (!item) return `Selected item ${itemId} is unavailable. Remove it before submitting.`;
    if (!item.isActive) return `${item.nameEn} (${item.sku}) is inactive. Remove it before submitting.`;
    if (!item.studentBillingEnabled) {
      return `${item.nameEn} (${item.sku}) is disabled for Student Billing. Remove it before submitting.`;
    }

    return null;
  }

  const selectedLines = useMemo(
    () =>
      Object.entries(lines)
        .map(([id, quantity]) => {
          const item = items.find((candidate) => candidate.id === id)
            ?? selectedItemSnapshots[id]
            ?? {
              id,
              sku: id,
              nameSi: 'Unavailable item',
              nameEn: 'Unavailable item',
              sellingPrice: '0.00',
              isActive: false,
              studentBillingEnabled: false,
              inventory: { quantity: 0, lowStockThreshold: 0 },
            };
          return { item, quantity };
        }),
    [items, lines, selectedItemSnapshots],
  );
  const invalidSelectedItemMessages = Object.keys(lines)
    .map((itemId) => selectedItemIssue(itemId))
    .filter((issue): issue is string => issue !== null);
  const hasInvalidSelectedItems = invalidSelectedItemMessages.length > 0;

  const subtotalCents = useMemo(
    () => calculateSubtotalCents(selectedLines),
    [selectedLines],
  );

  const totalQuantity = selectedLines.reduce(
    (sum, line) => sum + line.quantity,
    0,
  );

  const packingCents = active?.packingChargeEnabled
    ? parseMoneyToCents(packingCharge)
    : 0;
  const packingChargeError = Boolean(
    active?.packingChargeEnabled && !isValidPackingCharge(packingCharge, true),
  );

  const grandCents = subtotalCents + packingCents;
  const hasItems = selectedLines.length > 0;

  // --------------------------------------------------
  // Helpers
  // --------------------------------------------------

  function addItem(id: string) {
    const selectedItem = items.find((item) => item.id === id);
    if (!selectedItem || !selectedItem.isActive || !selectedItem.studentBillingEnabled) return;

    setLines((current) => ({
      ...current,
      [id]: (current[id] ?? 0) + 1,
    }));
    setSelectedItemSnapshots((current) => ({ ...current, [id]: selectedItem }));
    setInvalidSelectedItems((current) => {
      const { [id]: _resolved, ...remaining } = current;
      return remaining;
    });

    setStockWarning([]);
    setOverrideReason('');
    setErr(null);
  }

  function setQty(id: string, quantity: number) {
    setLines((current) => {
      if (!Number.isFinite(quantity) || quantity <= 0) {
        const { [id]: _removed, ...rest } = current;
        return rest;
      }

      return {
        ...current,
        [id]: Math.floor(quantity),
      };
    });

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setSelectedItemSnapshots((current) => {
        const { [id]: _removed, ...remaining } = current;
        return remaining;
      });
      setInvalidSelectedItems((current) => {
        const { [id]: _resolved, ...remaining } = current;
        return remaining;
      });
    }

    setStockWarning([]);
    setOverrideReason('');
    setErr(null);
  }

  function removeLine(id: string) {
    setLines((current) => {
      const { [id]: _removed, ...rest } = current;
      return rest;
    });
    setSelectedItemSnapshots((current) => {
      const { [id]: _removed, ...remaining } = current;
      return remaining;
    });
    setInvalidSelectedItems((current) => {
      const { [id]: _resolved, ...remaining } = current;
      return remaining;
    });

    setStockWarning([]);
    setOverrideReason('');
  }

  function resetForm() {
    setLines({});
    setSelectedItemSnapshots({});
    setInvalidSelectedItems({});

    setPackingCharge(
      active?.packingChargeEnabled && active.packingCharge != null
        ? formatCents(parseMoneyToCents(active.packingCharge))
        : '0.00',
    );

    setExistingSelected(null);
    setExistingSearch('');
    setExistingResults([]);

    setNewStudent({
      studentNumber: '',
      barcode: '',
      fullName: '',
      phone: '',
      email: '',
      address: '',
    });

    setStockWarning([]);
    setOverrideReason('');
    setErr(null);
  }

  async function refreshItemsAfterConflict() {
    setStockRefreshPending(true);
    setStockRefreshError(null);

    try {
      const refreshedItems = await api.get<Item[]>('/items');
      const freshItemsById = new Map(refreshedItems.map((item) => [item.id, item]));
      const refreshedSnapshots: Record<string, Item> = {};
      const invalidItems: Record<string, string> = {};
      const refreshedShortages: StockShortage[] = [];

      for (const [itemId, quantity] of Object.entries(lines)) {
        const previousItem = selectedItemSnapshots[itemId]
          ?? items.find((item) => item.id === itemId);
        const refreshedItem = freshItemsById.get(itemId);

        if (!refreshedItem) {
          if (previousItem) {
            refreshedSnapshots[itemId] = { ...previousItem, isActive: false };
            invalidItems[itemId] = `${previousItem.nameEn} (${previousItem.sku}) is no longer active or available. Remove it before submitting.`;
          } else {
            invalidItems[itemId] = 'A selected item is no longer available. Remove it before submitting.';
          }
          continue;
        }

        refreshedSnapshots[itemId] = refreshedItem;

        if (!refreshedItem.isActive) {
          invalidItems[itemId] = `${refreshedItem.nameEn} (${refreshedItem.sku}) is inactive. Remove it before submitting.`;
          continue;
        }

        if (!refreshedItem.studentBillingEnabled) {
          invalidItems[itemId] = `${refreshedItem.nameEn} (${refreshedItem.sku}) is disabled for Student Billing. Remove it before submitting.`;
          continue;
        }

        const available = refreshedItem.inventory?.quantity ?? 0;
        if (quantity > available) {
          refreshedShortages.push({
            itemId,
            nameSi: refreshedItem.nameSi,
            available,
            requested: quantity,
          });
        }
      }

      setItems(refreshedItems);
      setSelectedItemSnapshots(refreshedSnapshots);
      setInvalidSelectedItems(invalidItems);
      setStockWarning(refreshedShortages);
      setItemsError(false);
    } catch {
      setStockRefreshError(
        'Could not refresh current stock. Your selected quantities are preserved. Retry the stock refresh before continuing.',
      );
    } finally {
      setStockRefreshPending(false);
    }
  }

  // --------------------------------------------------
  // Submit
  // --------------------------------------------------

  async function submit(override = false) {
    if (busy) return;

    setErr(null);
    if (mode === 'new') setStudentAttempted(true);

    if (stockRefreshPending || stockRefreshError) {
      setErr('Refresh the item catalogue successfully before submitting this sale.');
      return;
    }

    const invalidSelectedItemId = Object.keys(lines).find((itemId) =>
      selectedItemIssue(itemId) !== null,
    );
    if (invalidSelectedItemId) {
      setErr(selectedItemIssue(invalidSelectedItemId) || 'A selected item is unavailable.');
      return;
    }

    if (!active) {
      setErr('Please select a company before creating a sale.');
      return;
    }

    if (mode === 'existing' && !existingSelected) {
      setErr('Select an existing student or choose New student.');
      return;
    }

    if (
      mode === 'new' &&
      (!newStudent.studentNumber.trim() || !newStudent.barcode.trim())
    ) {
      setErr('Please enter a student number and barcode.');
      return;
    }

    if (!hasItems) {
      setErr('Add at least one item before completing the sale.');
      return;
    }

    if (
      !Number.isSafeInteger(subtotalCents) ||
      subtotalCents < 0 ||
      !Number.isSafeInteger(grandCents) ||
      grandCents < 0 ||
      selectedLines.some(({ item, quantity }) => {
        const unitPriceCents = parseMoneyToCents(item.sellingPrice);

        return (
          !Number.isSafeInteger(unitPriceCents) ||
          unitPriceCents < 0 ||
          !isValidSaleQuantity(quantity) ||
          !Number.isSafeInteger(unitPriceCents * quantity)
        );
      })
    ) {
      setErr('Please check the item prices and quantities.');
      return;
    }

    if (!isValidPackingCharge(packingCharge, active.packingChargeEnabled)) {
      setErr('Enter a valid packing charge with up to 2 decimal places.');
      return;
    }

    if (override && !overrideReason.trim()) {
      setErr('Enter a reason before overriding insufficient stock.');
      return;
    }

    setBusy(true);
    setStockWarning([]);

    const payload = {
      companyId: active.id,
      student:
        mode === 'existing'
          ? {
              mode: 'existing',
              studentId: existingSelected!.id,
            }
          : {
              mode: 'new',
              studentNumber: newStudent.studentNumber.trim(),
              barcode: newStudent.barcode.trim(),
              fullName: newStudent.fullName.trim(),
              phone: newStudent.phone.trim() || null,
              email: newStudent.email.trim() || null,
              address: newStudent.address.trim() || null,
            },
      items: selectedLines.map(({ item, quantity }) => ({
        itemId: item.id,
        quantity,
      })),
      packingCharge: active.packingChargeEnabled
        ? packingCents / 100
        : 0,
      overrideStock: override,
      overrideReason: override
        ? overrideReason.trim()
        : undefined,
    };

    try {
      const created = await api.post<{ id: string; saleNumber: string }>(
        '/sales/with-student',
        payload,
      );

      resetForm();
      setCreatedSale(created);

      requestAnimationFrame(() => {
        studentSearchRef.current?.focus();
      });

      try {
        const freshItems = await api.get<Item[]>('/items');
        setItems(freshItems);
      } catch {
        // Sale is already saved.
      }
    } catch (error: unknown) {
      const apiError = error as {
        status?: number;
        message?: string;
        body?: {
          shortages?: StockShortage[];
        };
      };

      if (apiError.status === 409 && apiError.body?.shortages) {
        setStockWarning(apiError.body.shortages);
        setOverrideReason('');
        setErr('Insufficient stock for one or more items. Adjust quantities or request an administrator override.');
        await refreshItemsAfterConflict();
      } else {
        const message = getCreateError(error);
        setErr(message);
      }
    } finally {
      setBusy(false);
    }
  }

  // --------------------------------------------------
  // Guards
  // --------------------------------------------------

  if (loading) {
    return (
      <div className="new-sale-page space-y-5" aria-label="Loading new sale">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-slate-200" />

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]">
          <div className="sale-skeleton card h-56 bg-slate-100" />
          <div className="sale-skeleton card h-72 bg-slate-100" />
        </div>
      </div>
    );
  }

  if (!active) {
    return <Navigate to="/" replace />;
  }

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  const activeCompanyTone = companyColor(active.code);

  return (
    <div className="new-sale-page space-y-4">
      <PageHeader
        title="New Sale"
        subtitle="Creating a sale for the currently selected company."
        actions={
          <div className={`new-sale-company-badge flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2 ring-1 ring-inset ${activeCompanyTone.bg} ${activeCompanyTone.text} ${activeCompanyTone.ring}`}>
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/80 text-xs font-bold ring-1 ring-inset ${activeCompanyTone.ring}`}>
              {initials(active.name)}
            </span>
            <span className="min-w-0">
              <span className="block max-w-[220px] truncate text-sm font-semibold">{active.name}</span>
              <span className="mt-0.5 block font-mono text-[11px] opacity-75">{active.code}</span>
            </span>
          </div>
        }
      />

      {createdSale && (
        <div className="sale-notice sale-notice-success" role="status" aria-live="polite">
          <IconCheck size={18} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Sale created successfully</p>
            <p className="mt-0.5 text-xs">Invoice {createdSale.saleNumber} is ready.</p>
          </div>
          <Link to={`/sales/${createdSale.id}`} className="btn-secondary btn-sm sale-notice-action">
            View bill
          </Link>
          <button
            type="button"
            className="btn-primary btn-sm sale-notice-create"
            onClick={() => {
              setCreatedSale(null);
              resetForm();
              requestAnimationFrame(() => studentSearchRef.current?.focus());
            }}
          >
            Create another sale
          </button>
        </div>
      )}

      {err && (
        <div className="sale-notice sale-notice-error" role="alert">
          <IconWarning size={18} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1">{err}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErr(null)}
            className="shrink-0 rounded-md p-1 text-rose-600 hover:bg-rose-100"
          >
            <IconX size={15} />
          </button>
        </div>
      )}

      {(stockRefreshPending || stockRefreshError) && (
        <div
          className={`sale-stock-warning flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            stockRefreshError
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
          role={stockRefreshError ? 'alert' : 'status'}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            {stockRefreshError ? (
              <IconWarning size={18} className="shrink-0 text-rose-600" />
            ) : (
              <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-amber-300 border-t-amber-700" aria-hidden="true" />
            )}
            <span>{stockRefreshError || 'Refreshing item availability and stock before you continue...'}</span>
          </span>
          {stockRefreshError && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={stockRefreshPending}
              onClick={() => void refreshItemsAfterConflict()}
            >
              Retry stock refresh
            </button>
          )}
        </div>
      )}

      {invalidSelectedItemMessages.length > 0 && (
        <div className="sale-error rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          <p className="flex items-center gap-2 font-semibold"><IconWarning size={17} />Selected items need attention</p>
          <ul className="mt-2 list-inside list-disc space-y-1">
            {invalidSelectedItemMessages.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      <fieldset
        disabled={busy || stockRefreshPending}
        aria-busy={busy || stockRefreshPending}
        className="new-sale-workspace grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,380px)] 2xl:grid-cols-[minmax(0,1fr)_400px]"
      >

        {/* ==========================================
            LEFT COLUMN
        ========================================== */}

        <div className="min-w-0 space-y-4">

          {/* Student details */}

          <section className="sale-section card card-pad space-y-4" aria-labelledby="student-details-heading">

            <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-100">
                <IconUsers size={19} />
              </div>

              <div>
                <h2 id="student-details-heading" className="text-base font-semibold text-slate-900">
                  Student details
                </h2>

                <p className="mt-0.5 text-xs text-slate-500">
                  Select a registered student or register a new one.
                </p>
              </div>
            </div>

            <div role="group" aria-label="Choose student type" className="sale-student-mode grid grid-cols-2 gap-2 rounded-xl bg-slate-100/80 p-1.5">

              {(['existing', 'new'] as const).map((studentMode) => (
                <button
                  key={studentMode}
                  type="button"
                  onClick={() => {
                    setMode(studentMode);
                    setErr(null);
                  }}
                  aria-pressed={mode === studentMode}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-[background-color,color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 motion-reduce:transition-none ${
                    mode === studentMode
                      ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-500 hover:bg-white/60 hover:text-slate-800'
                  }`}
                >
                  {studentMode === 'existing' ? <IconUsers size={16} /> : <IconUser size={16} />}
                  {studentMode === 'existing'
                    ? 'Existing student'
                    : 'New student'}
                </button>
              ))}

            </div>

            {mode === 'existing' && (
              <div className="space-y-3">

                {existingSelected ? (
                  <div className="sale-student-selected flex items-center gap-3 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-3.5">

                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-xs font-semibold text-indigo-700 ring-1 ring-indigo-100">
                      {initials(existingSelected.fullName)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {existingSelected.fullName}
                      </p>

                      <p className="mt-1 font-mono text-xs text-slate-500">
                        {existingSelected.studentNumber}
                      </p>

                      <p className="mt-1 font-mono text-xs text-slate-500">
                        Barcode: {existingSelected.barcode || 'Not assigned'}
                      </p>

                      {existingSelected.phone && (
                        <p className="mt-1 text-xs text-slate-500">
                          {existingSelected.phone}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setExistingSelected(null)}
                      className="btn-secondary min-h-10 shrink-0 px-3 text-xs text-indigo-700 hover:border-indigo-200 hover:bg-white"
                    >
                      Change student
                    </button>

                  </div>
                ) : (
                  <>
                    <label htmlFor="student-search" className="form-label">
                      Search registered students
                    </label>

                    <div className="relative">
                      <IconSearch
                        size={17}
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />

                      <input
                        id="student-search"
                        ref={studentSearchRef}
                        className="form-input pl-10"
                        placeholder="Student number, barcode or name..."
                        autoComplete="off"
                        value={existingSearch}
                        onChange={(event) =>
                          setExistingSearch(event.target.value)
                        }
                      />
                    </div>

                    {studentSearchLoading && (
                      <p className="flex items-center gap-2 rounded-lg bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-700" role="status" aria-live="polite">
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-700" aria-hidden="true" />
                        Searching students...
                      </p>
                    )}

                    {!studentSearchLoading &&
                      existingSearch.trim() &&
                      existingResults.length === 0 && (
                        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                          No matching students found. Try another search or
                          register a new student.
                        </p>
                      )}

                    {existingResults.length > 0 && (
                      <div className="sale-student-results max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1" role="group" aria-label="Matching students">

                        {existingResults.map((student) => (
                          <button
                            key={student.id}
                            type="button"
                            className="sale-student-result flex min-h-14 w-full items-center gap-3 rounded-lg p-3 text-left transition hover:bg-indigo-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            onClick={() => {
                              setExistingSelected(student);
                              setExistingResults([]);
                              setExistingSearch('');
                              setErr(null);
                            }}
                          >
                            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">
                              {initials(getStudentDisplayName(student.fullName))}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-slate-800">
                                {getStudentDisplayName(student.fullName)}
                              </p>

                              <p className="mt-1 truncate font-mono text-xs text-slate-500">
                                {student.studentNumber}
                                {' · '}
                                {student.barcode || 'No barcode'}
                              </p>
                            </div>

                            <IconPlus
                              size={16}
                              className="shrink-0 text-indigo-500"
                            />
                          </button>
                        ))}

                      </div>
                    )}
                  </>
                )}

              </div>
            )}

            {mode === 'new' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

                <div>
                  <label htmlFor="student-number" className="form-label">
                    Student number <span className="text-rose-500">*</span>
                  </label>

                  <input
                    id="student-number"
                    className={`form-input ${studentAttempted && !newStudent.studentNumber.trim() ? 'error' : ''}`}
                    aria-invalid={studentAttempted && !newStudent.studentNumber.trim()}
                    aria-describedby={studentAttempted && !newStudent.studentNumber.trim() ? 'student-number-error' : undefined}
                    autoComplete="off"
                    required
                    maxLength={50}
                    value={newStudent.studentNumber}
                    onChange={(event) =>
                      {
                        setNewStudent((current) => ({
                          ...current,
                          studentNumber: event.target.value,
                        }));
                        setErr(null);
                      }
                    }
                    placeholder="e.g. STU-001"
                  />
                  {studentAttempted && !newStudent.studentNumber.trim() && (
                    <p id="student-number-error" className="form-error">Please enter a student number.</p>
                  )}
                </div>

                <div>
                  <label htmlFor="student-barcode" className="form-label">
                    Barcode <span className="text-rose-500">*</span>
                  </label>

                  <input
                    id="student-barcode"
                    className={`form-input ${studentAttempted && !newStudent.barcode.trim() ? 'error' : ''}`}
                    aria-invalid={studentAttempted && !newStudent.barcode.trim()}
                    aria-describedby={studentAttempted && !newStudent.barcode.trim() ? 'student-barcode-error' : undefined}
                    autoComplete="off"
                    required
                    maxLength={100}
                    value={newStudent.barcode}
                    onChange={(event) =>
                      {
                        setNewStudent((current) => ({
                          ...current,
                          barcode: event.target.value,
                        }));
                        setErr(null);
                      }
                    }
                    placeholder="Scan or enter barcode"
                  />
                  {studentAttempted && !newStudent.barcode.trim() && (
                    <p id="student-barcode-error" className="form-error">Please enter a barcode.</p>
                  )}
                </div>

                <div>
                  <label htmlFor="student-name" className="form-label">
                    Full name <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </label>

                  <input
                    id="student-name"
                    className="form-input"
                    autoComplete="name"
                    maxLength={200}
                    value={newStudent.fullName}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        fullName: event.target.value,
                      }))
                    }
                    placeholder="Student's full name"
                  />
                </div>

                <div>
                  <label htmlFor="student-phone" className="form-label">
                    Phone
                  </label>

                  <input
                    id="student-phone"
                    className="form-input"
                    type="tel"
                    autoComplete="tel"
                    value={newStudent.phone}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                    placeholder="Phone number"
                  />
                </div>

                <div>
                  <label htmlFor="student-email" className="form-label">
                    Email
                  </label>

                  <input
                    id="student-email"
                    className="form-input"
                    type="email"
                    autoComplete="email"
                    value={newStudent.email}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                    placeholder="name@example.com"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="student-address" className="form-label">
                    Address
                  </label>

                  <input
                    id="student-address"
                    className="form-input"
                    autoComplete="street-address"
                    value={newStudent.address}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        address: event.target.value,
                      }))
                    }
                    placeholder="Optional address"
                  />
                </div>

              </div>
            )}

          </section>

          {/* ==========================================
              ITEM CATALOGUE
          ========================================== */}

          <section className="sale-section sale-catalogue card overflow-hidden" aria-labelledby="catalogue-heading">

            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">

              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-100">
                  <IconPackage size={19} />
                </div>

                <div>
                  <h2 id="catalogue-heading" className="text-base font-semibold text-slate-900">
                    Item catalogue
                  </h2>

                  <p className="mt-0.5 text-xs text-slate-500">
                    Select items to add to the bill.
                  </p>
                </div>
              </div>

              <span className="shrink-0 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold tabular-nums text-indigo-700 ring-1 ring-inset ring-indigo-100">
                {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'} shown
              </span>

            </div>

            <div className="p-3">

              {/* Search and catalogue layout preferences */}

              <div className="mb-4 flex flex-wrap items-center gap-2.5">

                <div className="relative min-w-[220px] flex-1">

                  <IconSearch
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    className="form-input h-11 pl-10 pr-10 text-sm"
                    aria-label="Search items"
                    placeholder="Search by item name or SKU..."
                    value={itemQuery}
                    onChange={(event) => setItemQuery(event.target.value)}
                  />

                  {itemQuery && (
                    <button
                      type="button"
                      aria-label="Clear item search"
                      onClick={() => setItemQuery('')}
                      className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <IconX size={14} />
                    </button>
                  )}

                </div>

                <div
                  role="group"
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
                  aria-label="Catalogue view"
                >
                  <button
                    type="button"
                    disabled={!preferencesLoaded}
                    aria-pressed={itemView === 'grid'}
                    onClick={() => {
                      setItemView('grid');
                      setPreferencesDirty(true);
                    }}
                    className={`min-h-8 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      itemView === 'grid'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Grid
                  </button>

                  <button
                    type="button"
                    disabled={!preferencesLoaded}
                    aria-pressed={itemView === 'list'}
                    onClick={() => {
                      setItemView('list');
                      setPreferencesDirty(true);
                    }}
                    className={`min-h-8 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      itemView === 'list'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    List
                  </button>
                </div>

                {itemView === 'grid' && (
                  <div
                    role="group"
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
                    aria-label="Items per row"
                  >
                    {([2, 4, 6, 8] as const).map((count) => (
                      <button
                        key={count}
                        type="button"
                        disabled={!preferencesLoaded}
                        aria-label={`${count} items per row`}
                        aria-pressed={itemsPerRow === count}
                        onClick={() => {
                          setItemsPerRow(count);
                          setPreferencesDirty(true);
                        }}
                        className={`grid h-8 min-w-8 place-items-center rounded-md px-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          itemsPerRow === count
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                )}

              </div>

              {/* Loading */}

              {itemsLoading ? (
                    <div className={`sale-catalogue-grid grid gap-2.5 ${catalogueGridClass}`}>
                  {[0, 1, 2, 3, 4, 5].map((index) => (
                    <div
                      key={index}
                      className="sale-skeleton h-24 rounded-xl bg-slate-100"
                    />
                  ))}
                </div>
              ) : itemsError ? (
                <div className="sale-error flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
                  <IconWarning size={18} className="mt-0.5 shrink-0 text-rose-600" />
                  <span>Unable to load the item catalogue. Refresh the page and try
                  again.</span>
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
                  <IconSearch
                    size={23}
                    className="mx-auto text-slate-300"
                  />

                  <p className="mt-2 text-sm font-semibold text-slate-600">
                    No matching items
                  </p>

                  <p className="mt-1 text-xs text-slate-400">
                    Try a different name or SKU.
                  </p>
                </div>
              ) : (

                /* Compact item cards */

                <div className={`sale-catalogue-grid grid gap-2.5 ${catalogueGridClass}`}>

                  {filteredItems.map((item, index) => {
                    const alreadyAdded = (lines[item.id] ?? 0) > 0;
                    const itemColor = item.colorCode || DEFAULT_ITEM_COLOR;
                    const itemTextColor = getItemTextColor(itemColor);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => addItem(item.id)}
                        disabled={!item.isActive || !item.studentBillingEnabled}
                        aria-label={`Add ${item.nameEn} to bill. ${lines[item.id] ?? 0} selected.`}
                        title={`${item.nameEn} · ${item.sku}`}
                        style={{
                          animationDelay: `${Math.min(index, 8) * 24}ms`,
                          backgroundColor: itemColor,
                        }}
                        className={`sale-item-card group relative min-h-[148px] min-w-0 rounded-xl border p-3 text-left transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${itemView === 'list' ? 'sale-item-card-list' : ''} ${
                          alreadyAdded
                            ? 'sale-item-selected z-10 border-indigo-600 shadow-md ring-2 ring-indigo-500 ring-offset-2'
                            : 'border-slate-200/80 shadow-sm hover:border-indigo-400'
                        }`}
                      >

                        <div className="flex items-center justify-between gap-1">

                          <span className="max-w-[72%] truncate rounded-md bg-white/80 px-2 py-1 font-mono text-[11px] font-bold text-slate-700 ring-1 ring-inset ring-black/5">
                            {item.sku}
                          </span>

                          {alreadyAdded && (
                            <span className="sale-selected-quantity flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-lg bg-indigo-700 px-1.5 text-xs font-bold tabular-nums text-white shadow-sm" aria-label={`${lines[item.id]} selected`}>
                              <IconCheck size={12} />
                              {lines[item.id]}
                            </span>
                          )}

                        </div>

                        <div className="mt-2 flex min-w-0 items-center justify-between gap-1">

                          <span className="min-w-0">
                            <span className="sinhala block truncate text-xs font-semibold leading-5" style={{ color: itemTextColor }}>
                              {item.nameSi}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px] leading-4 opacity-75" style={{ color: itemTextColor }}>
                              {item.nameEn}
                            </span>
                          </span>

                          <IconPlus
                            size={13}
                            style={{ color: itemTextColor }}
                            className={`shrink-0 transition ${
                              alreadyAdded
                                ? 'text-indigo-600'
                                : 'text-slate-400 group-hover:text-indigo-600'
                            }`}
                          />

                        </div>

                        <div className="mt-auto border-t border-black/10 pt-2">

                          <p className="truncate text-sm font-bold tabular-nums" style={{ color: itemTextColor }}>
                            Rs {formatCents(parseMoneyToCents(item.sellingPrice))}
                          </p>
                          <p className={`mt-1 text-[11px] font-medium tabular-nums ${((item.inventory?.quantity ?? 0) <= 0) ? 'text-rose-700' : ''}`} style={(item.inventory?.quantity ?? 0) > 0 ? { color: itemTextColor, opacity: 0.78 } : undefined}>
                            {(item.inventory?.quantity ?? 0) <= 0 ? 'Out of stock' : `${item.inventory?.quantity ?? 0} available`}
                          </p>

                        </div>

                      </button>
                    );
                  })}

                </div>
              )}

              {!itemsLoading && !itemsError && items.length > 12 && (
                <p className="mt-3 text-center text-[11px] text-slate-400">
                  Showing up to 12 items. Search to find other items.
                </p>
              )}

            </div>

          </section>

        </div>

        {/* ==========================================
            RIGHT COLUMN — BILL SUMMARY
        ========================================== */}

        <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start">

          <section className="sale-bill-panel card overflow-hidden border-slate-200/80 shadow-sm" aria-labelledby="bill-summary-heading">

            {/* Bill header */}

            <div className="sale-bill-header flex items-center justify-between gap-3 border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-100">
                  <IconReceipt size={20} />
                </div>
                <div className="min-w-0">
                  <h2 id="bill-summary-heading" className="text-base font-bold text-slate-900">
                    Bill Summary
                  </h2>
                  <p className="mt-1 text-xs font-medium text-slate-600">
                    {totalQuantity} item{totalQuantity === 1 ? '' : 's'} selected
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-indigo-100 px-3 py-1.5 text-sm font-bold tabular-nums text-indigo-800">
                {totalQuantity}
              </span>

            </div>

            {/* Selected items */}

            <div className="sale-bill-lines max-h-[360px] overflow-y-auto px-4 py-1">

              {!hasItems ? (
                <div className="py-10 text-center">

                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-300 ring-1 ring-inset ring-indigo-100">
                    <IconReceipt size={23} />
                  </div>

                  <p className="mt-3 text-sm font-semibold text-slate-600">
                    Your bill is empty
                  </p>

                  <p className="mt-1 text-xs text-slate-400">
                    Select an item from the catalogue.
                  </p>

                </div>
              ) : (

                <div className="divide-y divide-slate-100">

                  {selectedLines.map(({ item, quantity }) => (

                    <div
                      key={item.id}
                      className={`sale-bill-line py-3.5 ${selectedItemIssue(item.id) ? 'rounded-lg border-l-2 border-rose-400 bg-rose-50/60 px-3' : ''}`}
                    >

                      {/* Item name and line total — one line */}

                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="sinhala truncate text-sm font-semibold text-slate-900">
                            {item.nameSi}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {item.nameEn} · Rs {formatCents(parseMoneyToCents(item.sellingPrice))} each
                          </p>
                        </div>

                        <p className="shrink-0 pt-0.5 text-sm font-bold tabular-nums text-slate-900">
                          Rs {formatCents(parseMoneyToCents(item.sellingPrice) * quantity)}
                        </p>

                      </div>

                      {/* Quantity controls */}

                      {selectedItemIssue(item.id) && (
                        <p className="mt-1 text-xs text-rose-700" role="alert">
                          {selectedItemIssue(item.id)}
                        </p>
                      )}

                      <div className="mt-2 flex items-center justify-between gap-2">

                        <p className="truncate text-[11px] tabular-nums text-slate-500">
                          {quantity} × Rs{' '}
                          {formatCents(parseMoneyToCents(item.sellingPrice))}
                          {!selectedItemIssue(item.id) && item.isActive && item.studentBillingEnabled && (
                            <>
                              {' · '}
                              {item.inventory?.quantity ?? 0} available
                            </>
                          )}
                        </p>

                        <div className="flex shrink-0 items-center gap-1">

                          <button
                            type="button"
                            aria-label={`Decrease ${item.nameEn} quantity`}
                            onClick={() =>
                              setQty(item.id, quantity - 1)
                            }
                            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-base font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                          >
                            −
                          </button>

                          <input
                            aria-label={`Quantity for ${item.nameEn}`}
                            className="h-9 w-14 rounded-lg border border-slate-200 bg-white text-center text-sm font-bold tabular-nums text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            value={quantity}
                            onChange={(event) => {
                              const raw = event.target.value;

                              if (raw === '') {
                                setQty(item.id, 0);
                                return;
                              }

                              const parsed = Number(raw);

                              if (Number.isFinite(parsed)) {
                                setQty(item.id, parsed);
                              }
                            }}
                          />

                          <button
                            type="button"
                            aria-label={`Increase ${item.nameEn} quantity`}
                            onClick={() =>
                              setQty(item.id, quantity + 1)
                            }
                            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-base font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                          >
                            +
                          </button>

                          <button
                            type="button"
                            aria-label={`Remove ${item.nameEn}`}
                            title="Remove item"
                            onClick={() => removeLine(item.id)}
                            className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          >
                            <IconTrash size={14} />
                          </button>

                        </div>

                      </div>

                    </div>

                  ))}

                </div>
              )}

            </div>

            {/* Price summary */}

              <div className="sale-bill-total space-y-3 border-t border-slate-100 bg-slate-50/70 px-4 py-4">

              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">
                  Subtotal
                </span>

                <span className="font-semibold tabular-nums text-slate-700">
                  Rs {formatCents(subtotalCents)}
                </span>
              </div>

              {/* Packing charge */}

              {active.packingChargeEnabled ? (
                <div className="space-y-2">

                  <div className="flex items-center justify-between gap-3">

                    <label
                      htmlFor="packing-charge"
                      className="text-sm font-medium text-slate-600"
                    >
                      Package packing
                    </label>

                    <div className="relative w-32">

                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                        Rs
                      </span>

                      <input
                        id="packing-charge"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100000"
                        step="0.01"
                        value={packingCharge}
                        onChange={(event) => {
                          setPackingCharge(event.target.value);
                          setErr(null);
                        }}
                        disabled={busy}
                        aria-invalid={packingChargeError}
                        aria-describedby={packingChargeError ? 'packing-charge-error' : undefined}
                        className={`form-input h-9 pl-9 text-right text-sm tabular-nums ${packingChargeError ? 'error' : ''}`}
                        aria-label="Packing charge"
                      />

                    </div>

                  </div>

                  {packingChargeError && (
                    <p id="packing-charge-error" className="form-error text-right">
                      Enter a valid packing charge with up to 2 decimal places.
                    </p>
                  )}

                  <p className="text-right text-[10px] text-slate-400">
                    Default: Rs {formatCents(parseMoneyToCents(active.packingCharge))}
                    {' '}· Editable
                  </p>

                </div>
              ) : (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">
                    Package packing
                  </span>

                  <span className="text-xs text-slate-400">
                    Disabled
                  </span>
                </div>
              )}

              {/* Grand total */}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">

                <div className="flex items-center justify-between gap-3">

                <div>
                  <p className="text-sm font-bold text-emerald-900">
                    Grand total
                  </p>

                  <p className="mt-1 text-xs text-emerald-700/80">
                    Including packing
                  </p>
                </div>

                <p className="text-xl font-bold tabular-nums text-emerald-800 sm:text-2xl">
                  Rs {formatCents(grandCents)}
                </p>

                </div>

              </div>

            </div>

            {/* Complete sale */}

            <div className="sale-bill-actions border-t border-slate-100 bg-white p-3">

              <button
                type="button"
                className="sale-complete-button btn-primary flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-indigo-600 px-4 text-sm shadow-sm hover:bg-indigo-700"
                aria-busy={busy}
                disabled={
                  !hasItems ||
                  busy ||
                  itemsLoading ||
                  itemsError ||
                  stockRefreshPending ||
                  Boolean(stockRefreshError) ||
                  hasInvalidSelectedItems
                }
                onClick={() => void submit(false)}
              >

                <span className="flex min-w-0 items-center gap-2">

                  {busy && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                    />
                  )}

                  {!busy && <IconReceipt size={18} />}
                  <span className="truncate">{busy ? 'Processing sale...' : 'Complete sale'}</span>

                </span>

                <span className="shrink-0 text-base font-bold tabular-nums">
                  Rs {formatCents(grandCents)}
                </span>

              </button>

              <p className="mt-2 text-center text-[10px] leading-4 text-slate-400">
                Verify student details and quantities before completing.
              </p>

            </div>

          </section>

          {/* ==========================================
              INSUFFICIENT STOCK
          ========================================== */}

          {stockWarning.length > 0 && (
            <section className="sale-stock-warning mt-4 overflow-hidden rounded-xl border border-amber-200 bg-white shadow-sm" aria-labelledby="stock-warning-heading">

              <div className="flex items-center gap-2.5 border-b border-amber-100 bg-amber-50 px-4 py-3.5 text-sm font-semibold text-amber-900">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-amber-700 ring-1 ring-inset ring-amber-200">
                  <IconWarning size={17} />
                </span>
                <span id="stock-warning-heading">Insufficient stock</span>
              </div>

              <div className="space-y-3 p-4">

                <p className="text-xs leading-5 text-slate-600">
                  Some items do not have enough stock. Check the quantities
                  below before requesting an override.
                </p>

                <ul className="space-y-2">

                  {stockWarning.map((shortage) => (
                    <li
                      key={shortage.itemId}
                      className="flex items-start justify-between gap-3 rounded-lg border border-amber-100 bg-amber-50/40 px-3 py-2.5 text-sm"
                    >
                      <span className="sinhala min-w-0 truncate font-medium text-slate-800">
                        {shortage.nameSi}
                      </span>

                      <span className="shrink-0 rounded-md bg-rose-50 px-2 py-1 text-xs font-semibold tabular-nums text-rose-700">
                        {shortage.available} available / {shortage.requested} requested
                      </span>
                    </li>
                  ))}

                </ul>

                <div className="border-t border-slate-100 pt-3">

                  {canOverrideStock ? (
                    <>

                  <label
                    htmlFor="override-reason"
                    className="form-label"
                  >
                    Reason for stock override
                  </label>

                  <textarea
                    id="override-reason"
                    className="form-input min-h-20 resize-y"
                    value={overrideReason}
                    onChange={(event) =>
                      setOverrideReason(event.target.value)
                    }
                    placeholder="Explain why this sale should proceed..."
                    maxLength={500}
                  />

                  <button
                    type="button"
                    className="btn-danger mt-3 w-full justify-center"
                    disabled={
                      !overrideReason.trim() ||
                      busy ||
                      !hasItems ||
                      stockRefreshPending ||
                      Boolean(stockRefreshError) ||
                      hasInvalidSelectedItems
                    }
                    onClick={() => void submit(true)}
                  >
                    {busy ? 'Processing...' : 'Override and complete sale'}
                  </button>

                    </>
                  ) : (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-700">
                      Reduce the quantity or ask an administrator to approve this sale.
                    </p>
                  )}

                </div>

              </div>

            </section>
          )}

        </aside>

      </fieldset>

    </div>
  );
}
