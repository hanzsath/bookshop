
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { useAuth } from '../lib/auth';
import { companyColor } from '../lib/companyColor';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import {
  IconPlus,
  IconBuilding,
  IconSearch,
  IconTrash,
  IconCheck,
  IconX,
  IconWarning,
  IconDownload,
} from '../components/icons';

interface Company {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  packingChargeEnabled: boolean;
  packingCharge: string | number;
  _count?: { students: number };
}

interface EditState {
  id: string;
  code: string;
  name: string;
  packingChargeEnabled: boolean;
  packingCharge: string;
}

function defaultFromDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function defaultToDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

// Validate packing amounts consistently for create and edit.
function parsePackingAmount(value: string): number | null {
  const raw = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return null;
  }

  const amount = Number(raw);

  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 100000
  ) {
    return null;
  }

  return amount;
}

async function downloadFile(url: string, fallbackName: string) {
  const response = await fetch(url, { credentials: 'include' });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Export failed');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackName;

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export default function CompaniesPage() {
  const { reload } = useCompany();
  const { user } = useAuth();
  const toast = useToast();

  const canExport =
    user?.role === 'superadmin' || user?.role === 'admin';

  const [rows, setRows] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [showInactive, setShowInactive] = useState(true);

  // Create company state
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [packingChargeEnabled, setPackingChargeEnabled] = useState(false);
  const [packingCharge, setPackingCharge] = useState('0.00');
  const [creating, setCreating] = useState(false);

  // Edit company state
  const [editing, setEditing] = useState<EditState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Company | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Export state
  const [exportTarget, setExportTarget] = useState<Company | null>(null);
  const [exportFrom, setExportFrom] = useState(defaultFromDate);
  const [exportTo, setExportTo] = useState(defaultToDate);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);

    try {
      const result = await api.get<Company[]>('/companies');
      setRows(result);
    } catch (error: unknown) {
      setLoadError(getErrorMessage(error, 'Failed to load companies'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();

    return rows.filter((company) => {
      const matchesSearch =
        !needle ||
        company.code.toLowerCase().includes(needle) ||
        company.name.toLowerCase().includes(needle);

      const matchesStatus = showInactive || company.isActive;

      return matchesSearch && matchesStatus;
    });
  }, [rows, q, showInactive]);

  const activeCount = rows.filter((company) => company.isActive).length;
  const inactiveCount = rows.length - activeCount;

  const studentCount = rows.reduce(
    (total, company) => total + (company._count?.students ?? 0),
    0
  );

  const canCreate =
    code.trim().length > 0 &&
    name.trim().length > 0 &&
    !creating;

  // Create company
  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canCreate) return;

    const packingAmount = parsePackingAmount(packingCharge);

    if (packingAmount === null) {
      toast.error(
        'Packing amount must be between 0 and 100,000 with maximum 2 decimal places'
      );
      return;
    }

    setCreating(true);

    try {
      await api.post('/companies', {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        packingChargeEnabled,
        packingCharge: packingAmount,
      });

      setCode('');
      setName('');
      setPackingChargeEnabled(false);
      setPackingCharge('0.00');

      await load();
      await reload();

      toast.success('Company added');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to add company'));
    } finally {
      setCreating(false);
    }
  }

  // Start editing
  function startEdit(company: Company) {
    setEditing({
      id: company.id,
      code: company.code,
      name: company.name,
      packingChargeEnabled: company.packingChargeEnabled,
      packingCharge: Number(company.packingCharge).toFixed(2),
    });
  }

  function cancelEdit() {
    if (!savingEdit) {
      setEditing(null);
    }
  }

  function patchEditing(patch: Partial<EditState>) {
    setEditing((previous) =>
      previous ? { ...previous, ...patch } : previous
    );
  }

  // Save company changes
  async function saveEdit() {
    if (!editing || savingEdit) return;

    const trimmedCode = editing.code.trim().toUpperCase();
    const trimmedName = editing.name.trim();

    if (!trimmedCode || !trimmedName) {
      toast.error('Company code and name are required');
      return;
    }

    const packingAmount = parsePackingAmount(editing.packingCharge);

    if (packingAmount === null) {
      toast.error(
        'Packing amount must be between 0 and 100,000 with maximum 2 decimal places'
      );
      return;
    }

    setSavingEdit(true);

    try {
      await api.patch(`/companies/${editing.id}`, {
        code: trimmedCode,
        name: trimmedName,
        packingChargeEnabled: editing.packingChargeEnabled,
        packingCharge: packingAmount,
      });

      setEditing(null);

      await load();
      await reload();

      toast.success('Company updated');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update company'));
    } finally {
      setSavingEdit(false);
    }
  }

  // Activate / deactivate company
  async function toggleActive(company: Company) {
    setTogglingId(company.id);

    try {
      await api.patch(`/companies/${company.id}`, {
        isActive: !company.isActive,
      });

      await load();
      await reload();

      toast.success(
        company.isActive ? 'Company deactivated' : 'Company activated'
      );
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update company'));
    } finally {
      setTogglingId(null);
    }
  }

  // Delete company
  async function doDelete() {
    if (!confirmDelete) return;

    setDeleting(true);

    try {
      await api.del(`/companies/${confirmDelete.id}`);

      setConfirmDelete(null);

      await load();
      await reload();

      toast.success('Company deleted');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to delete company'));
    } finally {
      setDeleting(false);
    }
  }

  // Export
  function openExport(company: Company) {
    setExportTarget(company);
    setExportFrom(defaultFromDate());
    setExportTo(defaultToDate());
  }

  async function submitExport() {
    if (!exportTarget) return;

    if (!exportFrom || !exportTo) {
      toast.error('Choose both dates');
      return;
    }

    if (exportFrom > exportTo) {
      toast.error('Start date must be on or before end date');
      return;
    }

    setExporting(true);

    try {
      await downloadFile(
        `/api/reports/export/company/${exportTarget.id}?from=${exportFrom}&to=${exportTo}`,
        `company-${exportTarget.code}-${exportFrom}-${exportTo}.xlsx`
      );

      toast.success('Excel export downloaded');
      setExportTarget(null);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Export failed'));
    } finally {
      setExporting(false);
    }
  }

  // Escape key closes inline edit
  useEffect(() => {
    if (!editing) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !savingEdit) {
        setEditing(null);
      }
    }

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, savingEdit]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Companies"
        subtitle="Manage student registration organizations."
      />

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard
          label="Total companies"
          value={rows.length.toLocaleString()}
          accent="blue"
          icon={<IconBuilding size={17} />}
        />

        <SummaryCard
          label="Active"
          value={activeCount.toLocaleString()}
          accent="green"
        />

        <SummaryCard
          label="Inactive"
          value={inactiveCount.toLocaleString()}
          accent="amber"
        />

        <SummaryCard
          label="Registered students"
          value={studentCount.toLocaleString()}
          accent="indigo"
        />
      </div>

      {/* Add company */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <span className="rounded-lg bg-brand-50 p-2 text-brand-700">
            <IconPlus size={17} />
          </span>

          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Add company
            </h2>

            <p className="text-xs text-slate-500">
              Create a new organization.
            </p>
          </div>
        </div>

        <form
          onSubmit={submitCreate}
          className="grid grid-cols-1 items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div>
            <label className="form-label" htmlFor="company-code">
              Company code <span className="text-red-500">*</span>
            </label>

            <input
              id="company-code"
              className="form-input font-mono uppercase"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ALPHA1"
              maxLength={30}
              required
            />
          </div>

          <div>
            <label className="form-label" htmlFor="company-name">
              Company name <span className="text-red-500">*</span>
            </label>

            <input
              id="company-name"
              className="form-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Alpha 1"
              maxLength={120}
              required
            />
          </div>

          <div>
            <label className="form-label" htmlFor="company-packing-enabled">
              Packing charge
            </label>

            <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm">
              <input
                id="company-packing-enabled"
                type="checkbox"
                checked={packingChargeEnabled}
                onChange={(event) =>
                  setPackingChargeEnabled(event.target.checked)
                }
                className="h-4 w-4 rounded"
              />
              Enable packing
            </label>
          </div>

          <div>
            <label className="form-label" htmlFor="company-packing-amount">
              Default amount (Rs.)
            </label>

            <input
              id="company-packing-amount"
              type="number"
              className="form-input"
              min="0"
              max="100000"
              step="0.01"
              value={packingCharge}
              onChange={(event) => setPackingCharge(event.target.value)}
              disabled={!packingChargeEnabled}
            />
          </div>

          <button
            type="submit"
            className="btn-primary h-10"
            disabled={!canCreate}
          >
            <IconPlus size={16} />
            {creating ? 'Adding…' : 'Add company'}
          </button>
        </form>
      </div>

      {/* Company list */}
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Company directory
            </h2>

            <p className="mt-0.5 text-xs text-slate-500">
              {filtered.length} of {rows.length} companies
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="relative block sm:w-64">
              <IconSearch
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                aria-label="Search companies"
                className="form-input pl-9"
                placeholder="Search code or name…"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(event) => setShowInactive(event.target.checked)}
                className="rounded border-slate-300"
              />
              Show inactive
            </label>
          </div>
        </div>

        {loading ? (
          <div className="space-y-4 p-5" aria-label="Loading companies">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="flex animate-pulse items-center gap-3"
              >
                <div className="h-9 w-9 rounded-lg bg-slate-100" />

                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded bg-slate-100" />
                  <div className="h-3 w-20 rounded bg-slate-100" />
                </div>

                <div className="h-7 w-20 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="p-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <div className="flex items-start gap-3">
                <IconWarning size={18} className="mt-0.5 text-red-700" />

                <div className="flex-1">
                  <p className="text-sm font-semibold text-red-800">
                    Couldn't load companies
                  </p>

                  <p className="mt-1 text-xs text-red-700">
                    {loadError}
                  </p>

                  <button
                    type="button"
                    className="btn-secondary btn-sm mt-3"
                    onClick={() => {
                      setLoading(true);
                      void load();
                    }}
                  >
                    Try again
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<IconBuilding size={30} />}
            title={
              q
                ? 'No matching companies'
                : showInactive
                  ? 'No companies yet'
                  : 'No active companies'
            }
            description={
              q
                ? 'Try a different company code or name.'
                : 'Add a company above or enable inactive companies.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Code</th>
                  <th className="table-num">Students</th>
                  <th className="table-num">Packing</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((company) => {
                  const color = companyColor(company.code);
                  const isEditing = editing?.id === company.id;

                  if (isEditing && editing) {
                    return (
                      <Fragment key={company.id}>
                        <tr className="bg-brand-50/30">
                          <td>
                            <input
                              aria-label="Company name"
                              className="form-input min-w-36"
                              value={editing.name}
                              onChange={(event) =>
                                patchEditing({ name: event.target.value })
                              }
                              autoFocus
                              maxLength={120}
                            />
                          </td>

                          <td>
                            <input
                              aria-label="Company code"
                              className="form-input min-w-24 font-mono uppercase"
                              value={editing.code}
                              onChange={(event) =>
                                patchEditing({
                                  code: event.target.value.toUpperCase(),
                                })
                              }
                              maxLength={30}
                            />
                          </td>

                          <td className="table-num">
                            {company._count?.students ?? 0}
                          </td>

                          <td className="table-num text-xs text-slate-500">
                            Editing…
                          </td>

                          <td>
                            <span className="text-xs text-slate-500">
                              Editing
                            </span>
                          </td>

                          <td>
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                onClick={() => void saveEdit()}
                                disabled={savingEdit}
                                title="Save changes"
                              >
                                <IconCheck size={14} />
                                {savingEdit ? 'Saving…' : 'Save'}
                              </button>

                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={cancelEdit}
                                disabled={savingEdit}
                                title="Cancel editing"
                              >
                                <IconX size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Packing configuration */}
                        <tr className="bg-brand-50/30">
                          <td colSpan={6} className="pt-0">
                            <div className="rounded-xl border border-slate-200 bg-white p-3">
                              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                                Packing configuration
                              </p>

                              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[auto_1fr]">
                                <label className="flex items-center gap-2 text-sm text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={editing.packingChargeEnabled}
                                    onChange={(event) =>
                                      patchEditing({
                                        packingChargeEnabled: event.target.checked,
                                      })
                                    }
                                    className="rounded border-slate-300"
                                  />

                                  Enable packing charge for new sales
                                </label>

                                <div className="sm:w-64">
                                  <label
                                    className="form-label"
                                    htmlFor={`packing-amount-${company.id}`}
                                  >
                                    Default packing amount (LKR)
                                  </label>

                                  <input
                                    id={`packing-amount-${company.id}`}
                                    type="number"
                                    min="0"
                                    max="100000"
                                    step="0.01"
                                    className="form-input"
                                    value={editing.packingCharge}
                                    onChange={(event) =>
                                      patchEditing({
                                        packingCharge: event.target.value,
                                      })
                                    }
                                    disabled={!editing.packingChargeEnabled}
                                    placeholder="0.00"
                                  />

                                  <p className="mt-1 text-xs text-slate-500">
                                    Cashiers can change this amount when
                                    creating a sale. Enter 0.00 if no
                                    default charge is required.
                                  </p>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    );
                  }

                  const packingLabel = company.packingChargeEnabled
                    ? `Rs ${Number(company.packingCharge).toFixed(2)}`
                    : 'Off';

                  return (
                    <tr key={company.id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold ${color.bg} ${color.text}`}
                          >
                            {company.code.slice(0, 2)}
                          </div>

                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {company.name}
                            </p>

                            <p className="text-xs text-slate-500">
                              {company._count?.students ?? 0} students
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="table-mono text-slate-500">
                        {company.code}
                      </td>

                      <td className="table-num tabular-nums font-medium">
                        {(company._count?.students ?? 0).toLocaleString()}
                      </td>

                      <td className="table-num whitespace-nowrap text-slate-600">
                        {packingLabel}
                      </td>

                      <td>
                        <StatusPill active={company.isActive} />
                      </td>

                      <td>
                        <div className="flex items-center justify-end gap-1">
                          {canExport && (
                            <button
                              type="button"
                              className="btn-ghost btn-sm text-emerald-700 hover:bg-emerald-50"
                              onClick={() => openExport(company)}
                              title="Export company matrix"
                              aria-label={`Export ${company.name} matrix`}
                            >
                              <IconDownload size={15} />
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => startEdit(company)}
                            disabled={!!editing || !!togglingId}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            className={`btn-sm ${
                              company.isActive
                                ? 'rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-amber-800 hover:bg-amber-100'
                                : 'rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-emerald-800 hover:bg-emerald-100'
                            }`}
                            onClick={() => void toggleActive(company)}
                            disabled={!!togglingId}
                          >
                            {togglingId === company.id
                              ? 'Updating…'
                              : company.isActive
                                ? 'Deactivate'
                                : 'Activate'}
                          </button>

                          <button
                            type="button"
                            className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                            onClick={() => setConfirmDelete(company)}
                            disabled={!!editing || !!togglingId}
                            title="Delete company"
                            aria-label={`Delete ${company.name}`}
                          >
                            <IconTrash size={15} />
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

      {/* Delete confirmation */}
      <Modal
        open={!!confirmDelete}
        onClose={() => !deleting && setConfirmDelete(null)}
        title="Delete company?"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmDelete(null)}
              disabled={deleting}
            >
              Cancel
            </button>

            <button
              type="button"
              className="btn-danger"
              onClick={() => void doDelete()}
              disabled={deleting}
            >
              <IconTrash size={15} />
              {deleting ? 'Deleting…' : 'Delete company'}
            </button>
          </>
        }
      >
        {confirmDelete && (
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <IconWarning size={18} className="mt-0.5 shrink-0" />

              <p className="text-xs leading-5">
                This action may be restricted if the company has linked
                students or sales. Check the result before deleting related
                records.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Company to delete</p>

              <p className="mt-1 font-semibold text-slate-900">
                {confirmDelete.name}
              </p>

              <p className="font-mono text-xs text-slate-500">
                {confirmDelete.code}
              </p>
            </div>

            {(confirmDelete._count?.students ?? 0) > 0 && (
              <p className="text-xs leading-5 text-slate-600">
                This company currently has{' '}
                <strong>{confirmDelete._count?.students}</strong> registered
                student(s). The server may reject deletion while linked records
                exist.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Excel export */}
      <Modal
        open={!!exportTarget}
        onClose={() => !exporting && setExportTarget(null)}
        title="Export company matrix"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setExportTarget(null)}
              disabled={exporting}
            >
              Cancel
            </button>

            <button
              type="button"
              className="btn-primary"
              onClick={() => void submitExport()}
              disabled={
                exporting ||
                !exportFrom ||
                !exportTo ||
                exportFrom > exportTo
              }
            >
              <IconDownload size={15} />
              {exporting ? 'Exporting…' : 'Download Excel'}
            </button>
          </>
        }
      >
        {exportTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-white p-2 text-emerald-700">
                  <IconDownload size={17} />
                </span>

                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {exportTarget.name}
                  </p>

                  <p className="font-mono text-xs text-slate-500">
                    {exportTarget.code}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-xs leading-5 text-slate-600">
                Download a student-by-item matrix for completed sales in the
                selected period.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="export-from">
                  From
                </label>

                <input
                  id="export-from"
                  type="date"
                  className="form-input"
                  value={exportFrom}
                  max={exportTo}
                  onChange={(event) => setExportFrom(event.target.value)}
                  required
                />
              </div>

              <div>
                <label className="form-label" htmlFor="export-to">
                  To
                </label>

                <input
                  id="export-to"
                  type="date"
                  className="form-input"
                  value={exportTo}
                  min={exportFrom}
                  onChange={(event) => setExportTo(event.target.value)}
                  required
                />
              </div>
            </div>

            <p className="text-xs text-slate-500">
              The export depends on the server's company report endpoint and
              its handling of historical sales.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  accent,
  icon,
}: {
  label: string;
  value: string;
  accent: 'blue' | 'green' | 'amber' | 'indigo';
  icon?: React.ReactNode;
}) {
  const styles = {
    blue: {
      border: 'border-l-blue-500',
      icon: 'bg-blue-50 text-blue-700',
    },
    green: {
      border: 'border-l-emerald-500',
      icon: 'bg-emerald-50 text-emerald-700',
    },
    amber: {
      border: 'border-l-amber-500',
      icon: 'bg-amber-50 text-amber-700',
    },
    indigo: {
      border: 'border-l-indigo-500',
      icon: 'bg-indigo-50 text-indigo-700',
    },
  };

  const style = styles[accent];

  return (
    <div className={`card card-pad border-l-[3px] ${style.border}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>

          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            {value}
          </p>
        </div>

        {icon && (
          <span className={`rounded-lg p-2 ${style.icon}`}>
            {icon}
          </span>
        )}
      </div>
    </div>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${
        active
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-slate-100 text-slate-500'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
      />

      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

