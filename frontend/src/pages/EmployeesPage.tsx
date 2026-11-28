
import {
  cloneElement,
  isValidElement,
  useId,
  type FormEvent,
  type ReactElement,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import { useToast } from '../components/ui/Toast';
import { sortEmployeesByNumber } from '../lib/employee-sort';
import './EmployeesPage.css';
import {
  IconPlus,
  IconSearch,
  IconTrash,
  IconWarning,
  IconUser,
  IconEye,
  IconEdit,
} from '../components/icons';

interface Employee {
  id: string;
  employeeNumber: string;
  fullName: string;
  nic: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  jobTitle: string | null;
  dateJoined: string | null;
  isActive: boolean;
  _count: { salaries: number };
}

type Filter = 'all' | 'active' | 'inactive';

interface EmpForm {
  employeeNumber: string;
  fullName: string;
  nic: string;
  phone: string;
  email: string;
  address: string;
  jobTitle: string;
  dateJoined: string;
}

const EMPTY: EmpForm = {
  employeeNumber: '',
  fullName: '',
  nic: '',
  phone: '',
  email: '',
  address: '',
  jobTitle: '',
  dateJoined: '',
};

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
}

interface SalaryHistory {
  id: string;
  salaryPeriod: string;
  fullDays: number;
  halfDays: number;
  garmentDays: number;
  fullDayRate: string;
  halfDayRate: string;
  garmentDayRate: string;
  bonus: string;
  amount: string;
  status: 'unpaid' | 'paid' | 'cancelled';
  paidAt: string | null;
}

interface EmployeeDetails extends Employee {
  attendanceSummary: {
    fullDays: number;
    halfDays: number;
    garmentDays: number;
    absentDays: number;
  };
  salaries: SalaryHistory[];
  currentSalary: SalaryHistory | null;
}

function displayDate(value: string | null): string {
  if (!value) return '—';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function EmployeesPage() {
  const toast = useToast();

  const [rows, setRows] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<EmpForm>(EMPTY);
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<Employee | null>(null);
  const [editForm, setEditForm] = useState<EmpForm>(EMPTY);
  const [savingEdit, setSavingEdit] = useState(false);
  const [detailTarget, setDetailTarget] = useState<EmployeeDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [delTarget, setDelTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function load(showLoading = true) {
    if (showLoading) setLoading(true);

    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (filter !== 'all') params.set('filter', filter);

      const query = params.toString();
      const result = await api.get<Employee[]>(
        `/employees${query ? `?${query}` : ''}`,
      );

      setRows(sortEmployeesByNumber(result));
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to load employees'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, filter]);

  const counts = useMemo(
    () => ({
      active: rows.filter((employee) => employee.isActive).length,
      inactive: rows.filter((employee) => !employee.isActive).length,
      withSalaryHistory: rows.filter(
        (employee) => employee._count.salaries > 0,
      ).length,
    }),
    [rows],
  );

  const canCreate =
    createForm.employeeNumber.trim().length > 0 &&
    createForm.fullName.trim().length > 0 &&
    !creating;

  async function submitCreate() {
    if (creating) return;

    const employeeNumber = createForm.employeeNumber.trim();
    const fullName = createForm.fullName.trim();

    if (!employeeNumber || !fullName) {
      toast.error('Employee number and full name are required');
      return;
    }

    setCreating(true);

    try {
      await api.post('/employees', {
        employeeNumber,
        fullName,
        nic: createForm.nic.trim() || null,
        phone: createForm.phone.trim() || null,
        email: createForm.email.trim() || null,
        address: createForm.address.trim() || null,
        jobTitle: createForm.jobTitle.trim() || null,
        dateJoined: createForm.dateJoined || null,
      });

      toast.success('Employee added successfully');
      setCreateOpen(false);
      setCreateForm(EMPTY);
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to add employee'));
    } finally {
      setCreating(false);
    }
  }

  function openEdit(employee: Employee) {
    setEditTarget(employee);
    setEditForm({
      employeeNumber: employee.employeeNumber,
      fullName: employee.fullName,
      nic: employee.nic ?? '',
      phone: employee.phone ?? '',
      email: employee.email ?? '',
      address: employee.address ?? '',
      jobTitle: employee.jobTitle ?? '',
      dateJoined: employee.dateJoined
        ? employee.dateJoined.slice(0, 10)
        : '',
    });
  }

  async function submitEdit() {
    if (!editTarget || savingEdit) return;

    if (!editForm.fullName.trim()) {
      toast.error('Full name is required');
      return;
    }

    setSavingEdit(true);

    try {
      await api.patch(`/employees/${editTarget.id}`, {
        fullName: editForm.fullName.trim(),
        nic: editForm.nic.trim() || null,
        phone: editForm.phone.trim() || '',
        email: editForm.email.trim() || '',
        address: editForm.address.trim() || '',
        jobTitle: editForm.jobTitle.trim() || '',
        dateJoined: editForm.dateJoined || null,
      });

      toast.success('Employee updated successfully');
      setEditTarget(null);
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update employee'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function openDetails(employee: Employee) {
    setLoadingDetails(true);
    try {
      const details = await api.get<EmployeeDetails>(`/employees/${employee.id}`);
      setDetailTarget(details);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to load employee details'));
    } finally {
      setLoadingDetails(false);
    }
  }

  async function toggleActive(employee: Employee) {
    if (updatingId) return;

    setUpdatingId(employee.id);

    try {
      await api.patch(`/employees/${employee.id}`, {
        isActive: !employee.isActive,
      });

      toast.success(
        employee.isActive
          ? 'Employee deactivated'
          : 'Employee activated',
      );

      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update employee'));
    } finally {
      setUpdatingId(null);
    }
  }

  async function submitDelete() {
    if (!delTarget || deleting) return;

    setDeleting(true);

    try {
      await api.del(`/employees/${delTarget.id}`);

      toast.success('Employee deleted');
      setDelTarget(null);
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to delete employee'));
    } finally {
      setDeleting(false);
    }
  }

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCreate();
  }

  function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitEdit();
  }

  const filterOptions: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All employees' },
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
  ];

  return (
    <div className="employees-page space-y-5">
      <PageHeader
        title="Employees"
        subtitle="Manage staff records and employment details. Salary entries are managed on the Salaries page."
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={() => setCreateOpen(true)}
          >
            <IconPlus size={16} />
            Add employee
          </button>
        }
      />

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Employees shown"
          value={loading ? '—' : rows.length.toLocaleString()}
          detail={q.trim() ? 'Matching your search and filter' : 'Current results'}
          icon={<IconUser size={20} />}
          color="brand"
        />
        <SummaryCard
          label="Active"
          value={loading ? '—' : counts.active.toLocaleString()}
          detail="In the current results"
          icon={<span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />}
          color="success"
        />
        <SummaryCard
          label="Inactive"
          value={loading ? '—' : counts.inactive.toLocaleString()}
          detail="In the current results"
          icon={<span className="h-2.5 w-2.5 rounded-full bg-slate-400" />}
          color="neutral"
        />
      </div>

      {/* Directory */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Staff directory
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Search staff and manage their employment status.
            </p>
          </div>

          <div className="relative w-full lg:max-w-sm">
            <IconSearch
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              className="form-input pl-9 pr-9"
              placeholder="Search name, number, NIC, phone or email…"
              aria-label="Search employees"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            {q && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQ('')}
                className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <span className="text-lg leading-none">×</span>
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
          {filterOptions.map((option) => {
            const selected = filter === option.value;

            const count =
              option.value === 'active'
                ? counts.active
                : option.value === 'inactive'
                  ? counts.inactive
                  : rows.length;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(option.value)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  selected
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {option.label}
                <span
                  className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                    selected
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {loading ? '—' : count}
                </span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="space-y-4 p-5" aria-label="Loading employees">
            {[0, 1, 2, 3, 4].map((index) => (
              <div
                key={index}
                className="flex animate-pulse items-center gap-3"
              >
                <div className="h-10 w-10 shrink-0 rounded-full bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-40 max-w-full rounded bg-slate-100" />
                  <div className="h-3 w-24 rounded bg-slate-100" />
                </div>
                <div className="hidden h-3 w-24 rounded bg-slate-100 sm:block" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<IconUser size={32} />}
            title={
              q.trim() || filter !== 'all'
                ? 'No matching employees'
                : 'No employees yet'
            }
            description={
              q.trim() || filter !== 'all'
                ? 'Try a different search term or select another status filter.'
                : 'Add your first employee to start managing staff and salary records.'
            }
            action={
              !q.trim() && filter === 'all' ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setCreateOpen(true)}
                >
                  <IconPlus size={14} />
                  Add employee
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-500 sm:px-5">
              <span>
                Showing{' '}
                <strong className="font-semibold text-slate-700">
                  {rows.length}
                </strong>{' '}
                {rows.length === 1 ? 'employee' : 'employees'}
              </span>
              {q.trim() && (
                <span className="max-w-[55%] truncate">
                  Search:{' '}
                  <strong className="font-medium text-slate-700">{q}</strong>
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Job title</th>
                    <th>Contact</th>
                    <th>Joined</th>
                    <th>Status</th>
                    <th className="min-w-52 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((employee) => (
                    <tr key={employee.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-100">
                            {initialsOf(employee.fullName)}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-52 truncate font-medium text-slate-900">
                              {employee.fullName}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                              {employee.employeeNumber}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="text-sm text-slate-600">
                        {employee.jobTitle || (
                          <span className="text-slate-400">Not specified</span>
                        )}
                      </td>

                      <td className="text-xs text-slate-600">
                        {employee.nic && (
                          <span className="block font-mono text-slate-700">
                            NIC: {employee.nic}
                          </span>
                        )}
                        {employee.phone && (
                          <a
                            href={`tel:${employee.phone}`}
                            className="block whitespace-nowrap hover:text-indigo-600"
                          >
                            {employee.phone}
                          </a>
                        )}
                        {employee.email && (
                          <a
                            href={`mailto:${employee.email}`}
                            className="mt-1 block max-w-52 truncate text-slate-500 hover:text-indigo-600"
                          >
                            {employee.email}
                          </a>
                        )}
                        {!employee.nic && !employee.phone && !employee.email && (
                          <span className="text-slate-400">No contact details</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap text-xs text-slate-500">
                        {displayDate(employee.dateJoined)}
                      </td>

                      <td>
                        <StatusPill active={employee.isActive} />
                      </td>

                      <td>
                        <div className="employee-actions flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition-colors hover:border-indigo-300 hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
                            onClick={() => void openDetails(employee)}
                            disabled={loadingDetails}
                            title={`View ${employee.fullName}`}
                            aria-label={`View ${employee.fullName}`}
                          >
                            <IconEye size={14} />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1"
                            onClick={() => openEdit(employee)}
                            title={`Edit ${employee.fullName}`}
                            aria-label={`Edit ${employee.fullName}`}
                          >
                            <IconEdit size={14} />
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={updatingId !== null}
                            className={`btn-ghost btn-sm disabled:opacity-50 ${
                              employee.isActive
                                ? 'text-amber-700 hover:bg-amber-50'
                                : 'text-emerald-700 hover:bg-emerald-50'
                            }`}
                            onClick={() => void toggleActive(employee)}
                          >
                            {updatingId === employee.id
                              ? 'Updating…'
                              : employee.isActive
                                ? 'Deactivate'
                                : 'Activate'}
                          </button>

                          <button
                            type="button"
                            className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                            onClick={() => setDelTarget(employee)}
                            title="Delete employee"
                            aria-label={`Delete ${employee.fullName}`}
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Create employee */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
        title="Add employee"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void submitCreate()}
              disabled={!canCreate}
            >
              <IconPlus size={15} />
              {creating ? 'Creating…' : 'Add employee'}
            </button>
          </>
        }
      >
        <form onSubmit={handleCreateSubmit} className="employee-form space-y-4">
          <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 p-3">
            <p className="text-sm font-medium text-indigo-900">
              Employee information
            </p>
            <p className="mt-1 text-xs leading-5 text-indigo-700">
              Employee number and full name are required. Other details can be added later.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Employee number" required>
              <input
                className="form-input"
                value={createForm.employeeNumber}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    employeeNumber: event.target.value,
                  })
                }
                maxLength={40}
                autoFocus
                required
                autoComplete="off"
                placeholder="e.g. EMP-001"
              />
            </Field>

            <Field label="Full name" required>
              <input
                className="form-input"
                value={createForm.fullName}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    fullName: event.target.value,
                  })
                }
                maxLength={200}
                required
                autoComplete="name"
                placeholder="Enter full name"
              />
            </Field>

            <Field label="NIC number">
              <input
                className="form-input"
                value={createForm.nic}
                onChange={(event) =>
                  setCreateForm({ ...createForm, nic: event.target.value })
                }
                maxLength={12}
                autoComplete="off"
                placeholder="e.g. 901234567V or 199012345678"
              />
            </Field>

            <Field label="Job title">
              <input
                className="form-input"
                value={createForm.jobTitle}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    jobTitle: event.target.value,
                  })
                }
                maxLength={100}
                placeholder="e.g. Store assistant"
              />
            </Field>

            <Field label="Date joined">
              <input
                type="date"
                className="form-input"
                value={createForm.dateJoined}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    dateJoined: event.target.value,
                  })
                }
              />
            </Field>

            <Field label="Phone">
              <input
                type="tel"
                className="form-input"
                value={createForm.phone}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    phone: event.target.value,
                  })
                }
                maxLength={30}
                autoComplete="tel"
                placeholder="Phone number"
              />
            </Field>

            <Field label="Email">
              <input
                type="email"
                className="form-input"
                value={createForm.email}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    email: event.target.value,
                  })
                }
                maxLength={254}
                autoComplete="email"
                placeholder="name@example.com"
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Address">
                <textarea
                  className="form-input"
                  rows={2}
                  value={createForm.address}
                  onChange={(event) =>
                    setCreateForm({
                      ...createForm,
                      address: event.target.value,
                    })
                  }
                  placeholder="Optional address"
                />
              </Field>
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit employee */}
      <Modal
        open={!!editTarget}
        onClose={() => {
          if (!savingEdit) setEditTarget(null);
        }}
        title="Edit employee"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditTarget(null)}
              disabled={savingEdit}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void submitEdit()}
              disabled={savingEdit || !editForm.fullName.trim()}
            >
              {savingEdit ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        {editTarget && (
          <form onSubmit={handleEditSubmit} className="employee-form space-y-4">
            <div>
              <Field label="Employee number">
                <input
                  className="form-input bg-slate-50 text-slate-500"
                  value={editTarget.employeeNumber}
                  disabled
                />
              </Field>
              <p className="form-hint">
                The employee number cannot be changed here.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Full name" required>
                <input
                  className="form-input"
                  value={editForm.fullName}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      fullName: event.target.value,
                    })
                  }
                  maxLength={200}
                  required
                />
              </Field>

              <Field label="NIC number">
                <input
                  className="form-input"
                  value={editForm.nic}
                  onChange={(event) =>
                    setEditForm({ ...editForm, nic: event.target.value })
                  }
                  maxLength={12}
                />
              </Field>

              <Field label="Job title">
                <input
                  className="form-input"
                  value={editForm.jobTitle}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      jobTitle: event.target.value,
                    })
                  }
                  maxLength={100}
                />
              </Field>

              <Field label="Date joined">
                <input
                  type="date"
                  className="form-input"
                  value={editForm.dateJoined}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      dateJoined: event.target.value,
                    })
                  }
                />
              </Field>

              <Field label="Phone">
                <input
                  type="tel"
                  className="form-input"
                  value={editForm.phone}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      phone: event.target.value,
                    })
                  }
                  maxLength={30}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Email">
                  <input
                    type="email"
                    className="form-input"
                    value={editForm.email}
                    onChange={(event) =>
                      setEditForm({
                        ...editForm,
                        email: event.target.value,
                      })
                    }
                    maxLength={254}
                  />
                </Field>
              </div>

              <div className="sm:col-span-2">
                <Field label="Address">
                  <textarea
                    className="form-input"
                    rows={2}
                    value={editForm.address}
                    onChange={(event) =>
                      setEditForm({
                        ...editForm,
                        address: event.target.value,
                      })
                    }
                  />
                </Field>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={!!detailTarget || loadingDetails}
        onClose={() => {
          if (!loadingDetails) setDetailTarget(null);
        }}
        title="Employee details"
        description={detailTarget ? `Employee profile · ${detailTarget.employeeNumber}` : 'Employee profile'}
        size="xl"
        footer={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setDetailTarget(null)}
            disabled={loadingDetails}
          >
            Close
          </button>
        }
      >
        {loadingDetails ? (
          <div className="py-8 text-center text-sm text-slate-500" role="status">
            Loading employee details…
          </div>
        ) : detailTarget ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="flex items-center justify-between gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-slate-50 p-5 md:col-span-2">
              <div className="flex min-w-0 items-center gap-4">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-indigo-100 bg-white text-indigo-600 shadow-sm">
                  <IconUser size={24} />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold text-slate-900">{detailTarget.fullName}</h3>
                  <p className="mt-1 text-sm text-slate-500">{detailTarget.jobTitle || 'Employee'}</p>
                </div>
              </div>
              <StatusPill active={detailTarget.isActive} />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Personal information</h4>
              <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <DetailField label="NIC" value={detailTarget.nic} />
                <DetailField label="Phone" value={detailTarget.phone} />
                <DetailField label="Email" value={detailTarget.email} />
                <DetailField label="Address" value={detailTarget.address} />
              </dl>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employment information</h4>
              <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <DetailField label="Employee number" value={detailTarget.employeeNumber} />
                <DetailField label="Job title" value={detailTarget.jobTitle} />
                <DetailField label="Date joined" value={displayDate(detailTarget.dateJoined)} />
                <DetailField label="Status" value={detailTarget.isActive ? 'Active' : 'Inactive'} />
              </dl>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Attendance summary · {new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </h4>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <SummaryValue
                  label="Full days"
                  value={detailTarget.attendanceSummary.fullDays}
                  tone="emerald"
                />
                <SummaryValue
                  label="Half days"
                  value={detailTarget.attendanceSummary.halfDays}
                  tone="amber"
                />
                <SummaryValue
                  label="Garment days"
                  value={detailTarget.attendanceSummary.garmentDays}
                  tone="indigo"
                />
                <SummaryValue
                  label="Absences"
                  value={detailTarget.attendanceSummary.absentDays}
                  tone="red"
                />
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Salary summary</h4>
              {detailTarget.currentSalary ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2">Current month <SalaryStatusBadge status={detailTarget.currentSalary.status} /></span>
                  <strong className="tabular-nums text-slate-900">
                    Rs. {Number(detailTarget.currentSalary.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No salary entry for the current month.</p>
              )}
              {detailTarget.salaries.length > 0 && (
                <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {detailTarget.salaries.map((salary) => (
                    <div key={salary.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                      <span className="text-slate-600">
                        {new Date(salary.salaryPeriod).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
                        <span className="ml-2"><SalaryStatusBadge status={salary.status} /></span>
                      </span>
                      <strong className="tabular-nums text-slate-800">
                        Rs. {Number(salary.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!delTarget}
        onClose={() => {
          if (!deleting) setDelTarget(null);
        }}
        title="Delete employee?"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setDelTarget(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => void submitDelete()}
              disabled={deleting}
            >
              <IconTrash size={15} />
              {deleting ? 'Deleting…' : 'Delete employee'}
            </button>
          </>
        }
      >
        {delTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <IconWarning size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Please review before deleting.</p>
                <p className="mt-1 leading-5">
                  Deletion may be blocked if salary records or other linked records exist.
                  If you need to preserve employment and payroll history, deactivate the employee instead.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">
                  {initialsOf(delTarget.fullName)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
                    {delTarget.fullName}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500">
                    {delTarget.employeeNumber}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
                <span className="text-slate-500">Linked salary records</span>
                <span className="font-semibold tabular-nums text-slate-800">
                  {delTarget._count.salaries}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 break-words font-medium text-slate-800">{value || '—'}</dd>
    </div>
  );
}

function SummaryValue({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'emerald' | 'amber' | 'indigo' | 'red';
}) {
  const styles = {
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
    indigo: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    red: 'border-red-200 bg-red-50 text-red-700',
  };

  return (
    <div className={`rounded-xl border px-3 py-3 ${styles[tone]}`}>
      <p className="text-xs font-medium opacity-80">{label}</p>
      <p className="mt-1 text-2xl font-bold leading-none tabular-nums">{value}</p>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  icon,
  color,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  color: 'brand' | 'success' | 'neutral';
}) {
  const styles = {
    brand: 'employee-summary-icon--brand',
    success: 'employee-summary-icon--success',
    neutral: 'employee-summary-icon--neutral',
  };

  return (
    <div className="card card-pad flex items-center gap-3">
      <div
        className={`employee-summary-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl ${styles[color]}`}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm text-slate-500">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">
          {value}
        </p>
        <p className="mt-0.5 truncate text-xs text-slate-400">{detail}</p>
      </div>
    </div>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return (
    <Badge tone={active ? 'success' : 'neutral'} className="employee-status">
      <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[var(--color-success)]' : 'bg-[var(--color-text-muted)]'}`} />
      {active ? 'Active' : 'Inactive'}
    </Badge>
  );
}

function SalaryStatusBadge({ status }: { status: SalaryHistory['status'] }) {
  const tone = status === 'paid' ? 'success' : status === 'unpaid' ? 'warning' : 'neutral';
  return <Badge tone={tone}>{status}</Badge>;
}

function Field({
  label,
  required = false,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const generatedId = useId();
  const isNativeControl =
    isValidElement(children) &&
    ['input', 'select', 'textarea'].includes(children.type as string);
  const existingId = isNativeControl
    ? (children as ReactElement<{ id?: string }>).props.id
    : undefined;
  const controlId = isNativeControl ? existingId ?? generatedId : undefined;
  const labeledChildren =
    isNativeControl && !existingId && controlId
      ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
      : children;

  return (
    <div className="min-w-0">
      <label htmlFor={controlId} className="form-label">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {labeledChildren}
    </div>
  );
}

