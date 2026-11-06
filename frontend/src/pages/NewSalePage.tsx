import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { initials } from '../lib/companyColor';
import PageHeader from '../components/ui/PageHeader';
import {
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
  IconWarning,
  IconUsers,
  IconBox,
  IconCheck,
} from '../components/icons';
import { useToast } from '../components/ui/Toast';

interface Student {
  id: string;
  studentNumber: string;
  fullName: string;
  phone?: string;
}

interface Item {
  id: string;
  sku: string;
  nameSi: string;
  nameEn: string;
  sellingPrice: string;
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

// Step 4: hardcoded constant removed.

export default function NewSalePage() {
  const navigate = useNavigate();
  const { active, loading } = useCompany();
  const toast = useToast();

  const studentSearchRef = useRef<HTMLInputElement>(null);

  // Step 1: default mode is now "new"
  const [mode, setMode] = useState<StudentMode>('new');

  const [newStudent, setNewStudent] = useState({
    studentNumber: '',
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

  const [lines, setLines] = useState<Record<string, number>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stockWarning, setStockWarning] = useState<StockShortage[]>([]);
  const [overrideReason, setOverrideReason] = useState('');

  // Step 2: packing charge state
  const [packingCharge, setPackingCharge] = useState('0.00');

  // ----------------------------------------------------------------
  // Load items
  // ----------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    async function loadItems() {
      setItemsLoading(true);
      setItemsError(false);

      try {
        const result = await api.get<Item[]>('/items');
        if (!cancelled) setItems(result);
      } catch {
        if (!cancelled) setItemsError(true);
      } finally {
        if (!cancelled) setItemsLoading(false);
      }
    }

    void loadItems();

    return () => {
      cancelled = true;
    };
  }, []);

  // Step 3: on company change (or its packing config changing), reset
  // student state AND reload the packing amount from the new company.
  useEffect(() => {
    setExistingSelected(null);
    setExistingSearch('');
    setExistingResults([]);
    setStudentSearchLoading(false);
    setErr(null);
    setStockWarning([]);
    setOverrideReason('');

    // Null-safe default amount.
    const defaultPacking =
      active?.packingChargeEnabled && active.packingCharge != null
        ? Number(active.packingCharge).toFixed(2)
        : '0.00';

    setPackingCharge(defaultPacking);
  }, [active?.id, active?.packingChargeEnabled, active?.packingCharge]);

  // Debounced student search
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
        if (!cancelled) setExistingResults(result.items);
      } catch {
        if (!cancelled) setExistingResults([]);
      } finally {
        if (!cancelled) setStudentSearchLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [existingSearch, mode, active?.id]);

  // ----------------------------------------------------------------
  // Derived values
  // ----------------------------------------------------------------
  const filteredItems = useMemo(() => {
    const query = itemQuery.trim().toLocaleLowerCase();

    const matches = !query
      ? items
      : items.filter(
          (item) =>
            item.sku.toLocaleLowerCase().includes(query) ||
            item.nameSi.toLocaleLowerCase().includes(query) ||
            item.nameEn.toLocaleLowerCase().includes(query),
        );

    return matches.slice(0, 8);
  }, [items, itemQuery]);

  const selectedLines = useMemo(
    () =>
      Object.entries(lines)
        .map(([id, quantity]) => ({
          item: items.find((item) => item.id === id),
          quantity,
        }))
        .filter(
          (line): line is { item: Item; quantity: number } =>
            line.item !== undefined,
        ),
    [items, lines],
  );

  const subtotal = useMemo(
    () =>
      selectedLines.reduce(
        (sum, line) => sum + Number(line.item.sellingPrice) * line.quantity,
        0,
      ),
    [selectedLines],
  );

  const totalQuantity = selectedLines.reduce(
    (sum, line) => sum + line.quantity,
    0,
  );

  // Step 4: use company-configured packing amount (or zero when disabled)
  const packing = active?.packingChargeEnabled
    ? Number(packingCharge) || 0
    : 0;

  const grand = subtotal + packing;
  const hasItems = selectedLines.length > 0;

  // ----------------------------------------------------------------
  // Helpers
  // ----------------------------------------------------------------
  function addItem(id: string) {
    setLines((current) => ({
      ...current,
      [id]: (current[id] ?? 0) + 1,
    }));
    setErr(null);
  }

  function setQty(id: string, quantity: number) {
    setLines((current) => {
      if (!Number.isFinite(quantity) || quantity <= 0) {
        const { [id]: _removed, ...rest } = current;
        return rest;
      }
      return { ...current, [id]: Math.floor(quantity) };
    });
    setErr(null);
  }

  function removeLine(id: string) {
    setLines((current) => {
      const { [id]: _removed, ...rest } = current;
      return rest;
    });
  }

  function resetForm() {
    setLines({});

    // Step 5: reset packing charge to the company's current default
    setPackingCharge(
      active?.packingChargeEnabled && active.packingCharge != null
        ? Number(active.packingCharge).toFixed(2)
        : '0.00',
    );

    setExistingSelected(null);
    setExistingSearch('');
    setExistingResults([]);
    setNewStudent({
      studentNumber: '',
      fullName: '',
      phone: '',
      email: '',
      address: '',
    });
    setStockWarning([]);
    setOverrideReason('');
    setErr(null);
  }

  // ----------------------------------------------------------------
  // Submit
  // ----------------------------------------------------------------
  async function submit(override = false) {
    if (busy) return;

    setErr(null);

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
      (!newStudent.studentNumber.trim() || !newStudent.fullName.trim())
    ) {
      setErr('Student number and full name are required.');
      return;
    }

    if (!hasItems) {
      setErr('Add at least one item before completing the sale.');
      return;
    }

    if (
      !Number.isFinite(subtotal) ||
      selectedLines.some(
        ({ item, quantity }) =>
          !Number.isFinite(Number(item.sellingPrice)) ||
          Number(item.sellingPrice) < 0 ||
          !Number.isInteger(quantity) ||
          quantity < 1,
      )
    ) {
      setErr('Please check the item prices and quantities.');
      return;
    }

    // Step 6: validate packing amount when enabled
    if (
      active.packingChargeEnabled &&
      (packingCharge.trim() === '' ||
        !Number.isFinite(Number(packingCharge)) ||
        Number(packingCharge) < 0 ||
        Number(packingCharge) > 100000 ||
        !/^\d+(\.\d{1,2})?$/.test(packingCharge.trim()))
    ) {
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
          ? { mode: 'existing', studentId: existingSelected!.id }
          : {
              mode: 'new',
              studentNumber: newStudent.studentNumber.trim(),
              fullName: newStudent.fullName.trim(),
              phone: newStudent.phone.trim() || null,
              email: newStudent.email.trim() || null,
              address: newStudent.address.trim() || null,
            },
      items: selectedLines.map(({ item, quantity }) => ({
        itemId: item.id,
        quantity,
      })),
      // Step 6: send packing amount; backend uses 0 when company is disabled
      packingCharge: active.packingChargeEnabled
        ? Number(packingCharge)
        : 0,
      overrideStock: override,
      overrideReason: override ? overrideReason.trim() : undefined,
    };

    try {
      await api.post('/sales/with-student', payload);

      toast.success('Sale saved — ready for the next.');

      resetForm();

      requestAnimationFrame(() => {
        studentSearchRef.current?.focus();
      });

      try {
        const freshItems = await api.get<Item[]>('/items');
        setItems(freshItems);
      } catch {
        // Non-fatal — sale is already saved, form is already reset.
      }
    } catch (error: unknown) {
      const apiError = error as {
        status?: number;
        message?: string;
        body?: { shortages?: StockShortage[] };
      };

      if (apiError.status === 409 && apiError.body?.shortages) {
        setStockWarning(apiError.body.shortages);
        setOverrideReason('');
        setErr(null);
      } else {
        const message =
          apiError.message || 'Unable to complete the sale. Please try again.';
        setErr(message);
        toast.error(message);
      }
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------------------
  // Guards
  // ----------------------------------------------------------------
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="card h-56 animate-pulse bg-slate-100" />
          <div className="card h-72 animate-pulse bg-slate-100" />
        </div>
      </div>
    );
  }

  if (!active) {
    return <Navigate to="/" replace />;
  }

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------
  return (
    <div className="space-y-6">
      <PageHeader
        title="New Sale"
        subtitle={
          <>
            Creating a sale for{' '}
            <strong className="font-semibold text-slate-800">
              {active.name}
            </strong>{' '}
            <span className="font-mono text-xs">({active.code})</span>
          </>
        }
      />

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
        {/* ---------------- Student ---------------- */}
        <div className="min-w-0 space-y-5">
          <section className="card card-pad space-y-5">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <IconUsers size={20} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Student details
                </h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Select a registered student or register a new one.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              {(['existing', 'new'] as const).map((studentMode) => (
                <button
                  key={studentMode}
                  type="button"
                  onClick={() => {
                    setMode(studentMode);
                    setErr(null);
                  }}
                  aria-pressed={mode === studentMode}
                  className={`min-h-10 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    mode === studentMode
                      ? 'bg-white text-brand-700 shadow-sm ring-1 ring-slate-200/70'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {studentMode === 'existing'
                    ? 'Existing student'
                    : 'New student'}
                </button>
              ))}
            </div>

            {mode === 'existing' && (
              <div className="space-y-3">
                {existingSelected ? (
                  <div className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
                      {initials(existingSelected.fullName)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {existingSelected.fullName}
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-500">
                        {existingSelected.studentNumber}
                      </div>
                      {existingSelected.phone && (
                        <div className="mt-1 text-xs text-slate-500">
                          {existingSelected.phone}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setExistingSelected(null)}
                      className="rounded-lg px-2.5 py-2 text-xs font-semibold text-brand-700 transition hover:bg-white"
                    >
                      Change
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
                        placeholder="Student number, name or phone…"
                        autoComplete="off"
                        value={existingSearch}
                        onChange={(event) =>
                          setExistingSearch(event.target.value)
                        }
                      />
                    </div>

                    {studentSearchLoading && (
                      <p className="text-xs text-slate-500">
                        Searching students…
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
                      <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1">
                        {existingResults.map((student) => (
                          <button
                            key={student.id}
                            type="button"
                            className="flex w-full items-center gap-3 rounded-lg p-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            onClick={() => {
                              setExistingSelected(student);
                              setExistingResults([]);
                              setExistingSearch('');
                              setErr(null);
                            }}
                          >
                            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                              {initials(student.fullName)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-slate-800">
                                {student.fullName}
                              </p>
                              <p className="mt-1 truncate font-mono text-xs text-slate-500">
                                {student.studentNumber}
                                {student.phone ? ` · ${student.phone}` : ''}
                              </p>
                            </div>
                            <IconPlus
                              size={16}
                              className="shrink-0 text-slate-400"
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
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="student-number" className="form-label">
                    Student number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="student-number"
                    className="form-input"
                    autoComplete="off"
                    required
                    maxLength={100}
                    value={newStudent.studentNumber}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        studentNumber: event.target.value,
                      }))
                    }
                    placeholder="e.g. STU-001"
                  />
                </div>

                <div>
                  <label htmlFor="student-name" className="form-label">
                    Full name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="student-name"
                    className="form-input"
                    autoComplete="name"
                    required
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

          {/* ---------------- Item catalogue ---------------- */}
          <section className="card card-pad">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                  <IconBox size={20} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Item catalogue
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Search by Sinhala name, English name or SKU.
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-600">
                {filteredItems.length} shown
              </span>
            </div>

            <div className="relative mb-4">
              <IconSearch
                size={17}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="form-input pl-10"
                aria-label="Search items"
                placeholder="Search items…"
                value={itemQuery}
                onChange={(event) => setItemQuery(event.target.value)}
              />
              {itemQuery && (
                <button
                  type="button"
                  aria-label="Clear item search"
                  onClick={() => setItemQuery('')}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <IconX size={15} />
                </button>
              )}
            </div>

            {itemsLoading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((index) => (
                  <div
                    key={index}
                    className="h-28 animate-pulse rounded-xl bg-slate-100"
                  />
                ))}
              </div>
            ) : itemsError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                Unable to load the item catalogue. Refresh the page and try
                again.
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center">
                <IconSearch size={24} className="mx-auto text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-600">
                  No matching items
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Try a different name or SKU.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredItems.map((item) => {
                  // Step 7: compact card — no stock badge, no English name
                  const alreadyAdded = (lines[item.id] ?? 0) > 0;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addItem(item.id)}
                      aria-label={`Add ${item.nameEn} to bill`}
                      className={`group rounded-xl border p-4 text-left transition duration-150 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        alreadyAdded
                          ? 'border-brand-200 bg-brand-50/40'
                          : 'border-slate-200 bg-white hover:border-brand-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="sinhala truncate text-sm font-semibold text-slate-900">
                            {item.nameSi}
                          </p>
                          <p className="mt-1.5 truncate font-mono text-[10px] text-slate-400">
                            {item.sku}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <span className="text-sm font-semibold tabular-nums text-slate-800">
                          Rs {Number(item.sellingPrice).toFixed(2)}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            alreadyAdded
                              ? 'text-brand-700'
                              : 'text-brand-600 group-hover:text-brand-700'
                          }`}
                        >
                          {alreadyAdded ? (
                            <>
                              <IconCheck size={14} />
                              Added ({lines[item.id]})
                            </>
                          ) : (
                            <>
                              <IconPlus size={14} />
                              Add item
                            </>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {!itemsLoading && !itemsError && items.length > 8 && (
              <p className="mt-4 text-center text-xs text-slate-400">
                Showing up to 8 items. Use search to find other items.
              </p>
            )}
          </section>
        </div>

        {/* ---------------- Bill summary ---------------- */}
        <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Bill summary
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {totalQuantity} item{totalQuantity === 1 ? '' : 's'} selected
                </p>
              </div>
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <IconPlus size={19} />
              </div>
            </div>

            <div className="max-h-[360px] overflow-y-auto px-5 py-4">
              {!hasItems ? (
                <div className="py-8 text-center">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-50 text-slate-300">
                    <IconBox size={24} />
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-600">
                    Your bill is empty
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">
                    Select an item from the catalogue to get started.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {selectedLines.map(({ item, quantity }) => (
                    <div key={item.id} className="flex items-start gap-3">
                      {/* Step 8: richer bill summary line */}
                      <div className="min-w-0 flex-1">
                        <p className="sinhala text-sm font-semibold text-slate-800">
                          {item.nameSi}
                        </p>

                        <p className="mt-1 text-xs tabular-nums text-slate-500">
                          Qty {quantity} × Rs{' '}
                          {Number(item.sellingPrice).toFixed(2)}
                        </p>

                        <p className="mt-1 text-sm font-semibold tabular-nums text-slate-800">
                          Rs{' '}
                          {(Number(item.sellingPrice) * quantity).toFixed(2)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <input
                          aria-label={`Quantity for ${item.nameEn}`}
                          className="h-9 w-14 rounded-lg border border-slate-200 bg-white text-center text-sm tabular-nums outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/10"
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
                          aria-label={`Remove ${item.nameEn}`}
                          title="Remove item"
                          onClick={() => removeLine(item.id)}
                          className="grid h-9 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                        >
                          <IconTrash size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-medium tabular-nums text-slate-700">
                  Rs {subtotal.toFixed(2)}
                </span>
              </div>

              {/* Step 9: editable packing charge, only when company enables it */}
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
                        onChange={(event) =>
                          setPackingCharge(event.target.value)
                        }
                        disabled={busy}
                        className="form-input h-10 pl-9 text-right text-sm tabular-nums"
                        aria-label="Packing charge"
                      />
                    </div>
                  </div>

                  <p className="text-right text-[10px] text-slate-400">
                    Default: Rs {Number(active.packingCharge).toFixed(2)} ·
                    Editable
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Package packing</span>
                  <span className="text-xs text-slate-400">Disabled</span>
                </div>
              )}

              <div className="flex items-end justify-between gap-3 border-t border-slate-200 pt-3">
                <span className="text-sm font-semibold text-slate-800">
                  Grand total
                </span>
                <span className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
                  Rs {grand.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="p-4">
              <button
                type="button"
                className="btn-primary flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4"
                disabled={!hasItems || busy || itemsLoading || itemsError}
                onClick={() => void submit(false)}
              >
                <span className="flex items-center gap-2">
                  {busy && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                    />
                  )}
                  {busy ? 'Processing sale…' : 'Complete sale'}
                </span>
                <span className="shrink-0 text-sm tabular-nums">
                  Rs {grand.toFixed(2)}
                </span>
              </button>

              <p className="mt-2 text-center text-[10px] leading-4 text-slate-400">
                Please verify the student and quantities before completing.
              </p>
            </div>
          </section>

          {/* Insufficient stock */}
          {stockWarning.length > 0 && (
            <section className="mt-4 overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-card">
              <div className="flex items-center gap-2 border-b border-amber-100 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                <IconWarning size={17} />
                Insufficient stock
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
                      className="flex items-start justify-between gap-3 text-sm"
                    >
                      <span className="sinhala min-w-0 truncate text-slate-700">
                        {shortage.nameSi}
                      </span>
                      <span className="shrink-0 text-xs font-medium tabular-nums text-rose-700">
                        {shortage.available} available / {shortage.requested}{' '}
                        requested
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-slate-100 pt-3">
                  <label htmlFor="override-reason" className="form-label">
                    Reason for stock override
                  </label>
                  <textarea
                    id="override-reason"
                    className="form-input min-h-20 resize-y"
                    value={overrideReason}
                    onChange={(event) =>
                      setOverrideReason(event.target.value)
                    }
                    placeholder="Explain why this sale should proceed…"
                    maxLength={500}
                  />

                  <button
                    type="button"
                    className="btn-danger mt-3 w-full justify-center"
                    disabled={!overrideReason.trim() || busy || !hasItems}
                    onClick={() => void submit(true)}
                  >
                    {busy ? 'Processing…' : 'Override and complete sale'}
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* General errors */}
          {err && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            >
              <IconWarning size={17} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 leading-5">{err}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setErr(null)}
                className="shrink-0 rounded-md p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-700"
              >
                <IconX size={15} />
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
