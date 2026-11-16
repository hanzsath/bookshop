import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { initials } from '../lib/companyColor';
import { resolveGarmentDaysDraft } from '../lib/salary-draft';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import {
  IconCheck,
  IconReceipt,
  IconTrash,
  IconX,
  IconSearch,
  IconWarning,
  IconChevronRight,
  IconCalendar,
} from '../components/icons';
import '../styles/SalariesPage.css';

type Status = 'unpaid' | 'paid' | 'cancelled';
type StatusFilter = 'all' | 'not_saved' | 'unpaid' | 'paid' | 'cancelled';

interface AttendanceEmployee {
  id: string;
  employeeNumber: string;
  fullName: string;
  jobTitle: string | null;
  summary: {
    fullDays: number;
    halfDays: number;
    garmentDays: number;
    absentDays: number;
    recordedDays: number;
    unrecordedDays: number;
  };
}

interface AttendanceResponse {
  month: string;
  daysInMonth: number;
  employees: AttendanceEmployee[];
}

interface SalaryRow {
  id: string;
  employeeId: string;
  salaryPeriod: string;
  fullDays: number;
  halfDays: number;
  garmentDays?: number;
  fullDayRate: string;
  halfDayRate: string;
  garmentDayRate: string;
  bonus: string;
  amount: string;
  status: Status;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
  employee: {
    id: string;
    employeeNumber: string;
    fullName: string;
    isActive: boolean;
  };
  enterer?: {
    id: string;
    displayName: string;
  };
}

interface SalaryDraft {
  fullDays: string;
  halfDays: string;
  garmentDays: string;
  fullDayRate: string;
  halfDayRate: string;
  garmentDayRate: string;
  bonus: string;
  notes: string;
}

interface SalaryEmployee {
  employee: AttendanceEmployee;
  salary: SalaryRow | null;
  draft: SalaryDraft;
}

function currentPeriod(): string {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
  ].join('-');
}

function shiftPeriod(period: string, offset: number): string {
  const [year, month] = period.split('-').map(Number);
  const date = new Date(year, month - 1 + offset, 1);

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function periodLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);

  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function toDraft(salary: SalaryRow | null, employee: AttendanceEmployee): SalaryDraft {
  if (salary) {
    return {
      fullDays: String(salary.fullDays),
      halfDays: String(salary.halfDays),
      garmentDays: String(
        resolveGarmentDaysDraft(
          salary.garmentDays,
          employee.summary.garmentDays,
          salary.status,
        ),
      ),
      fullDayRate: String(salary.fullDayRate),
      halfDayRate: String(salary.halfDayRate),
      garmentDayRate: String(salary.garmentDayRate),
      bonus: String(salary.bonus),
      notes: salary.notes ?? '',
    };
  }

  return {
    fullDays: String(employee.summary.fullDays),
    halfDays: String(employee.summary.halfDays),
    garmentDays: String(employee.summary.garmentDays),
    fullDayRate: '',
    halfDayRate: '',
    garmentDayRate: '',
    bonus: '0',
    notes: '',
  };
}

function moneyCents(value: string | number): number {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return 0;

  return Math.round(amount * 100);
}

function formatMoney(cents: number): string {
  return `Rs. ${(cents / 100).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function calculateCents(draft: SalaryDraft): number {
  const fullDays = Math.max(0, Number(draft.fullDays) || 0);
  const halfDays = Math.max(0, Number(draft.halfDays) || 0);
  const garmentDays = Math.max(0, Number(draft.garmentDays) || 0);

  return (
    fullDays * moneyCents(draft.fullDayRate) +
    halfDays * moneyCents(draft.halfDayRate) +
    garmentDays * moneyCents(draft.garmentDayRate) +
    moneyCents(draft.bonus)
  );
}

function statusLabel(status: Status | null): string {
  if (!status) return 'Not saved';

  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function SalariesPage() {
  const toast = useToast();

  const [period, setPeriod] = useState(currentPeriod());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [employeeQuery, setEmployeeQuery] = useState('');

  const [employees, setEmployees] = useState<SalaryEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function loadData(showLoading = true) {
    if (showLoading) setLoading(true);
    setLoadError(false);

    try {
      const [attendance, salaries] = await Promise.all([
        api.get<AttendanceResponse>(
          `/attendance?month=${encodeURIComponent(period)}`,
        ),
        api.get<SalaryRow[]>(
          `/salaries?period=${encodeURIComponent(period)}`,
        ),
      ]);

      const salaryByEmployee = new Map(
        salaries.map((salary) => [salary.employeeId, salary]),
      );

      setEmployees(
        attendance.employees.map((employee) => {
          const salary = salaryByEmployee.get(employee.id) ?? null;

          return {
            employee,
            salary,
            draft: toDraft(salary, employee),
          };
        }),
      );
    } catch (error: unknown) {
      setLoadError(true);
      toast.error(getErrorMessage(error, 'Failed to load salary data'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();

    // Reload when the selected month changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

  function updateDraft(
    employeeId: string,
    field: keyof SalaryDraft,
    value: string,
  ) {
    setEmployees((previous) =>
      previous.map((item) =>
        item.employee.id === employeeId
          ? {
              ...item,
              draft: {
                ...item.draft,
                [field]: value,
              },
            }
          : item,
      ),
    );
  }

  async function saveSalary(item: SalaryEmployee) {
    const { employee, draft, salary } = item;

    if (salary?.status === 'paid') {
      toast.error('Paid salaries cannot be edited.');
      return;
    }

    const fullDays = Number(draft.fullDays);
    const halfDays = Number(draft.halfDays);
    const garmentDays = Number(draft.garmentDays);
    const fullDayRate = Number(draft.fullDayRate);
    const halfDayRate = Number(draft.halfDayRate);
    const garmentDayRate = Number(draft.garmentDayRate);
    const bonus = Number(draft.bonus);

    if (
      !Number.isInteger(fullDays) ||
      !Number.isInteger(halfDays) ||
      !Number.isInteger(garmentDays) ||
      fullDays < 0 ||
      halfDays < 0 ||
      garmentDays < 0 ||
      fullDays > 31 ||
      halfDays > 31 ||
      garmentDays > 31
    ) {
      toast.error('Enter valid attendance day counts.');
      return;
    }

    if (fullDays + halfDays + garmentDays > 31) {
      toast.error('Full, half, and garment days cannot exceed 31 combined.');
      return;
    }

    const monetaryValues = [fullDayRate, halfDayRate, garmentDayRate, bonus];

    if (
      monetaryValues.some(
        (value) =>
          !Number.isFinite(value) ||
          value < 0 ||
          value > 9999999999.99,
      )
    ) {
      toast.error('Enter valid non-negative salary amounts.');
      return;
    }

    if (
      [draft.fullDayRate, draft.halfDayRate, draft.garmentDayRate, draft.bonus].some(
        (value) => value.trim() === '',
      )
    ) {
      toast.error('Enter all day rates and the bonus amount.');
      return;
    }

    if (
      [draft.fullDayRate, draft.halfDayRate, draft.garmentDayRate, draft.bonus]
        .some((value) => !/^\d{1,10}(?:\.\d{1,2})?$/.test(value.trim()))
    ) {
      toast.error('Salary amounts must have no more than two decimal places.');
      return;
    }

    setSavingId(employee.id);

    try {
      await api.post('/salaries', {
        employeeId: employee.id,
        salaryPeriod: period,
        fullDays,
        halfDays,
        garmentDays,
        fullDayRate,
        halfDayRate,
        garmentDayRate,
        bonus,
        notes: draft.notes.trim() || null,
      });

      toast.success(`Salary saved for ${employee.fullName}.`);
      await loadData(false);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to save salary'));
    } finally {
      setSavingId(null);
    }
  }

  async function updateStatus(item: SalaryEmployee, status: Status) {
    if (!item.salary) return;

    if (
      status === 'cancelled' &&
      !window.confirm(`Cancel the salary entry for ${item.employee.fullName}?`)
    ) {
      return;
    }

    setUpdatingId(item.employee.id);

    try {
      await api.patch(`/salaries/${item.salary.id}/status`, { status });

      toast.success(
        status === 'paid'
          ? 'Salary marked as paid.'
          : status === 'unpaid'
            ? 'Salary marked as unpaid.'
            : 'Salary cancelled.',
      );

      await loadData(false);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update salary status'));
    } finally {
      setUpdatingId(null);
    }
  }

  async function deleteSalary(item: SalaryEmployee) {
    if (!item.salary || item.salary.status === 'paid') return;

    const confirmed = window.confirm(
      `Delete the salary entry for ${item.employee.fullName}? This cannot be undone.`,
    );

    if (!confirmed) return;

    setDeletingId(item.employee.id);

    try {
      await api.del(`/salaries/${item.salary.id}`);

      toast.success('Salary entry deleted.');
      await loadData(false);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to delete salary'));
    } finally {
      setDeletingId(null);
    }
  }

  const filteredEmployees = useMemo(() => {
    const query = employeeQuery.trim().toLocaleLowerCase();

    return employees.filter(({ employee, salary }) => {
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'not_saved' && !salary) ||
        salary?.status === statusFilter;
      const matchesQuery =
        !query ||
        employee.fullName.toLocaleLowerCase().includes(query) ||
        employee.employeeNumber.toLocaleLowerCase().includes(query);

      return matchesStatus && matchesQuery;
    });
  }, [employees, statusFilter, employeeQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: employees.length,
      not_saved: 0,
      unpaid: 0,
      paid: 0,
      cancelled: 0,
    };

    for (const { salary } of employees) {
      if (!salary) counts.not_saved++;
      else counts[salary.status]++;
    }

    return counts;
  }, [employees]);

  const hasDraftChanges = employees.some(({ employee, salary, draft }) => {
    const original = toDraft(salary, employee);
    return (Object.keys(original) as (keyof SalaryDraft)[]).some(
      (field) => draft[field] !== original[field],
    );
  });

  function changePeriod(nextPeriod: string) {
    if (!nextPeriod || nextPeriod === period) return;

    if (
      hasDraftChanges &&
      !window.confirm('Discard unsaved salary changes and switch months?')
    ) {
      return;
    }

    setPeriod(nextPeriod);
  }

  const totals = useMemo(() => {
    const result = {
      paid: 0,
      unpaid: 0,
      cancelled: 0,
      saved: 0,
      notSaved: 0,
      projected: 0,
    };

    for (const item of employees) {
      if (!item.salary) {
        result.notSaved++;
        result.projected += calculateCents(item.draft);
        continue;
      }

      result.saved++;

      const amount = moneyCents(item.salary.amount);

      if (item.salary.status === 'paid') result.paid += amount;
      else if (item.salary.status === 'unpaid') result.unpaid += amount;
      else result.cancelled += amount;
    }

    return result;
  }, [employees]);

  const statusOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'not_saved', label: 'Not saved' },
    { value: 'unpaid', label: 'Unpaid' },
    { value: 'paid', label: 'Paid' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <div className="salary-page space-y-6">
      <PageHeader
        title="Salaries"
        subtitle="Prepare monthly salaries using attendance, individual day rates and bonuses."
      />

      <section className="salary-toolbar card">
        <div className="salary-period-main">
          <span className="salary-period-icon">
            <IconCalendar size={20} />
          </span>
          <div className="min-w-0">
            <p className="salary-info-label">Payroll period</p>
            <h2 className="salary-period-title">{periodLabel(period)}</h2>
          </div>
        </div>

        <div className="salary-period-actions">
          <div className="salary-month-nav">
            <button
              type="button"
              aria-label="Previous month"
              className="salary-month-arrow"
              onClick={() => changePeriod(shiftPeriod(period, -1))}
              disabled={loading || !!savingId || !!updatingId || !!deletingId}
            >
              <IconChevronRight size={16} className="rotate-180" />
            </button>
            <button
              type="button"
              className="salary-current-month"
              onClick={() => changePeriod(currentPeriod())}
              disabled={period === currentPeriod() || !!savingId || !!updatingId || !!deletingId}
            >
              This month
            </button>
            <button
              type="button"
              aria-label="Next month"
              className="salary-month-arrow"
              onClick={() => changePeriod(shiftPeriod(period, 1))}
              disabled={loading || !!savingId || !!updatingId || !!deletingId}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          <label className="sr-only" htmlFor="salary-period">
            Choose salary month
          </label>
          <input
            id="salary-period"
            type="month"
            className="form-input salary-period-input"
            value={period}
            onChange={(event) => changePeriod(event.target.value)}
            disabled={loading || !!savingId || !!updatingId || !!deletingId}
          />
        </div>

        <div className="salary-month-info">
          <div className="salary-progress-copy">
            <span className="salary-info-label">Monthly progress</span>
            <strong>{totals.saved} / {employees.length}</strong>
          </div>
          <div
            className="salary-progress-track"
            role="progressbar"
            aria-label="Salary entries saved"
            aria-valuemin={0}
            aria-valuemax={employees.length}
            aria-valuenow={totals.saved}
          >
            <span
              style={{
                width: `${employees.length ? Math.min((totals.saved / employees.length) * 100, 100) : 0}%`,
              }}
            />
          </div>
          <span className="salary-info-caption">salary entries saved</span>
        </div>
      </section>

      <section className="salary-summary-grid">
        <article className="salary-summary-card salary-summary-paid">
          <span className="salary-summary-label">Paid</span>
          <strong>{formatMoney(totals.paid)}</strong>
          <span className="salary-summary-caption">Completed payments</span>
        </article>

        <article className="salary-summary-card salary-summary-unpaid">
          <span className="salary-summary-label">Unpaid</span>
          <strong>{formatMoney(totals.unpaid)}</strong>
          <span className="salary-summary-caption">Awaiting payment</span>
        </article>

        <article className="salary-summary-card salary-summary-pending">
          <span className="salary-summary-label">Not saved</span>
          <strong>{totals.notSaved}</strong>
          <span className="salary-summary-caption">Employees without entries</span>
        </article>

        <article className="salary-summary-card salary-summary-projected">
          <span className="salary-summary-label">Unsaved estimate</span>
          <strong>{formatMoney(totals.projected)}</strong>
          <span className="salary-summary-caption">Based on current draft values</span>
        </article>
      </section>

      <section className="salary-sheet card">
        <div className="salary-sheet-header">
          <div>
            <h2>Monthly salary sheet</h2>
            <p>
              Review attendance, set day rates, and track payment status.
            </p>
          </div>

          <label className="salary-search">
            <IconSearch size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search employees"
              placeholder="Find employee..."
              value={employeeQuery}
              onChange={(event) => setEmployeeQuery(event.target.value)}
            />
          </label>
        </div>

        <div className="salary-status-filters" aria-label="Filter employees by salary status">
          {statusOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={statusFilter === option.value}
              onClick={() => setStatusFilter(option.value)}
              className={`salary-filter-button ${statusFilter === option.value ? 'is-active' : ''}`}
            >
              {option.label}
              <span>{statusCounts[option.value]}</span>
            </button>
          ))}
        </div>

        {loading ? (
          <div className="salary-loading">
            {[0, 1, 2, 3, 4].map((item) => (
              <div className="salary-loading-row" key={item}>
                <span />
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="salary-load-error">
            <span className="salary-error-icon"><IconWarning size={20} /></span>
            <strong>Salary data could not be loaded</strong>
            <p>Check your connection, then try this month again.</p>
            <button type="button" className="btn-secondary btn-sm" onClick={() => void loadData()}>
              Try again
            </button>
          </div>
        ) : employees.length === 0 ? (
          <EmptyState
            icon={<IconReceipt size={32} />}
            title="No active employees"
            description="Add active employees before preparing monthly salaries."
          />
        ) : filteredEmployees.length === 0 ? (
          <EmptyState
            icon={<IconReceipt size={32} />}
            title="No matching employees"
            description="Try another status filter to see salary entries."
          />
        ) : (
          <div className="salary-table-scroll">
            <table className="salary-table">
              <thead>
                <tr>
                  <th className="salary-employee-column">Employee</th>
                  <th>Full days</th>
                  <th>Half days</th>
                  <th>Garment days</th>
                  <th>Full-day rate</th>
                  <th>Half-day rate</th>
                  <th>Garment-day rate</th>
                  <th>Bonus</th>
                  <th className="salary-total-column">Total</th>
                  <th>Status</th>
                  <th className="salary-actions-column">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredEmployees.map((item) => {
                  const { employee, salary, draft } = item;
                  const isPaid = salary?.status === 'paid';
                  const isSaving = savingId === employee.id;
                  const isUpdating = updatingId === employee.id;
                  const isDeleting = deletingId === employee.id;
                  const isBusy = isSaving || isUpdating || isDeleting;
                  const totalCents = calculateCents(draft);
                  const invalidDayTotal =
                    (Number(draft.fullDays) || 0) +
                    (Number(draft.halfDays) || 0) +
                    (Number(draft.garmentDays) || 0) > 31;

                  return (
                    <tr
                      key={employee.id}
                      className={isPaid ? 'salary-row-paid' : ''}
                    >
                      <td className="salary-employee-column">
                        <div className="salary-employee-info">
                          <span className="salary-employee-avatar">
                            {initials(employee.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="salary-employee-name block">
                              {employee.fullName}
                            </span>
                            <span className="salary-employee-meta block">
                              {employee.employeeNumber}
                              {employee.jobTitle ? ` · ${employee.jobTitle}` : ''}
                            </span>
                            <span
                              className="salary-attendance-meta"
                              aria-label={`Attendance summary: ${employee.summary.fullDays} full days, ${employee.summary.halfDays} half days, ${employee.summary.garmentDays} garment days, ${employee.summary.absentDays} absent days`}
                            >
                              <span className="salary-attendance-chip salary-attendance-full">
                                {employee.summary.fullDays} full
                              </span>
                              <span className="salary-attendance-chip salary-attendance-half">
                                {employee.summary.halfDays} half
                              </span>
                              <span className="salary-attendance-chip salary-attendance-garment">
                                {employee.summary.garmentDays} garment
                              </span>
                              <span className="salary-attendance-chip salary-attendance-absent">
                                {employee.summary.absentDays} absent
                              </span>
                            </span>
                          </span>
                        </div>
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} full days`}
                          className="salary-number-input salary-day-input"
                          type="number"
                          min="0"
                          max="31"
                          step="1"
                          value={draft.fullDays}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'fullDays', event.target.value)
                          }
                        />
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} half days`}
                          className="salary-number-input salary-day-input"
                          type="number"
                          min="0"
                          max="31"
                          step="1"
                          value={draft.halfDays}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'halfDays', event.target.value)
                          }
                        />
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} garment days`}
                          className="salary-number-input salary-day-input"
                          type="number"
                          min="0"
                          max="31"
                          step="1"
                          value={draft.garmentDays}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'garmentDays', event.target.value)
                          }
                        />
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} full-day rate`}
                          className="salary-number-input salary-money-input"
                          type="number"
                          min="0"
                          max="9999999999.99"
                          step="0.01"
                          placeholder="0.00"
                          value={draft.fullDayRate}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'fullDayRate', event.target.value)
                          }
                        />
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} half-day rate`}
                          className="salary-number-input salary-money-input"
                          type="number"
                          min="0"
                          max="9999999999.99"
                          step="0.01"
                          placeholder="0.00"
                          value={draft.halfDayRate}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'halfDayRate', event.target.value)
                          }
                        />
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} garment-day rate`}
                          className="salary-number-input salary-money-input"
                          type="number"
                          min="0"
                          max="9999999999.99"
                          step="0.01"
                          placeholder="0.00"
                          value={draft.garmentDayRate}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'garmentDayRate', event.target.value)
                          }
                        />
                      </td>

                      <td>
                        <input
                          aria-label={`${employee.fullName} bonus`}
                          className="salary-number-input salary-money-input"
                          type="number"
                          min="0"
                          max="9999999999.99"
                          step="0.01"
                          placeholder="0.00"
                          value={draft.bonus}
                          disabled={isPaid || isBusy}
                          onChange={(event) =>
                            updateDraft(employee.id, 'bonus', event.target.value)
                          }
                        />
                      </td>

                      <td className="salary-total-column">
                        <strong className="salary-total-value">
                          {formatMoney(totalCents)}
                        </strong>
                        <span className="salary-total-caption">{salary ? 'Live total' : 'Preview'}</span>
                        <span className="salary-breakdown">
                          {draft.fullDays} × {formatMoney(moneyCents(draft.fullDayRate))} = {formatMoney((Number(draft.fullDays) || 0) * moneyCents(draft.fullDayRate))}
                          <br />
                          {draft.halfDays} × {formatMoney(moneyCents(draft.halfDayRate))} = {formatMoney((Number(draft.halfDays) || 0) * moneyCents(draft.halfDayRate))}
                          <br />
                          {draft.garmentDays} × {formatMoney(moneyCents(draft.garmentDayRate))} = {formatMoney((Number(draft.garmentDays) || 0) * moneyCents(draft.garmentDayRate))}
                          <br />
                          Bonus {formatMoney(moneyCents(draft.bonus))}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`salary-status salary-status-${salary?.status ?? 'new'}`}
                        >
                          {salary?.status === 'paid' && <IconCheck size={12} />}
                          {salary?.status === 'cancelled' && <IconX size={12} />}
                          {statusLabel(salary?.status ?? null)}
                        </span>
                        {invalidDayTotal && (
                          <span className="salary-validation-hint">
                            Maximum 31 days
                          </span>
                        )}
                      </td>

                      <td className="salary-actions-column">
                        <div className="salary-row-actions">
                          {!isPaid && (
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              disabled={isBusy || invalidDayTotal}
                              onClick={() => void saveSalary(item)}
                            >
                              {isSaving ? 'Saving…' : salary ? 'Save' : 'Add salary'}
                            </button>
                          )}

                          {salary?.status === 'unpaid' && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => void updateStatus(item, 'paid')}
                            >
                              <IconCheck size={13} />
                              Pay
                            </button>
                          )}

                          {salary?.status === 'paid' && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => void updateStatus(item, 'unpaid')}
                            >
                              Unmark
                            </button>
                          )}

                          {salary?.status === 'cancelled' && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => void updateStatus(item, 'unpaid')}
                            >
                              Restore
                            </button>
                          )}

                          {salary && salary.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn-ghost btn-sm"
                              disabled={isBusy || isPaid}
                              onClick={() => void updateStatus(item, 'cancelled')}
                              title="Cancel salary"
                            >
                              <IconX size={14} />
                            </button>
                          )}

                          {salary && salary.status !== 'paid' && (
                            <button
                              type="button"
                              className="btn-ghost btn-sm salary-delete-button"
                              disabled={isBusy}
                              onClick={() => void deleteSalary(item)}
                              title="Delete salary entry"
                            >
                              <IconTrash size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && employees.length > 0 && (
          <div className="salary-sheet-footer">
            <span>
              Showing {filteredEmployees.length} of {employees.length} active employees
            </span>
            <span>
              Saved entries use their stored attendance and rate values.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
