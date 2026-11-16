import type { ChangeEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { initials } from '../lib/companyColor';
import { resolveGarmentDaysDraft } from '../lib/salary-draft';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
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

function hasSalaryDraftChanges(item: SalaryEmployee): boolean {
  const original = toDraft(item.salary, item.employee);
  return (Object.keys(original) as (keyof SalaryDraft)[]).some(
    (field) => item.draft[field] !== original[field],
  );
}

export default function SalariesPage() {
  const toast = useToast();

  const [period, setPeriod] = useState(currentPeriod());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);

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

    const hasUnsavedChanges = hasSalaryDraftChanges(item);
    const confirmation =
      status === 'cancelled'
        ? `Cancel the salary entry for ${item.employee.fullName}?${hasUnsavedChanges ? ' Unsaved edits will be discarded.' : ''}`
        : hasUnsavedChanges
          ? 'Discard unsaved salary edits and continue?'
          : null;

    if (confirmation && !window.confirm(confirmation)) {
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

    const hasUnsavedChanges = hasSalaryDraftChanges(item);
    const confirmed = window.confirm(
      `Delete the salary entry for ${item.employee.fullName}? This cannot be undone.${hasUnsavedChanges ? ' Unsaved edits will also be discarded.' : ''}`,
    );

    if (!confirmed) return;

    setDeletingId(item.employee.id);

    try {
      await api.del(`/salaries/${item.salary.id}`);

      toast.success('Salary entry deleted.');
      setSelectedEmployeeId(null);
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

  const hasDraftChanges = employees.some(hasSalaryDraftChanges);

  const selectedEmployee = employees.find(
    (item) => item.employee.id === selectedEmployeeId,
  ) ?? null;

  function discardDraft(employeeId: string) {
    setEmployees((previous) =>
      previous.map((item) =>
        item.employee.id === employeeId
          ? { ...item, draft: toDraft(item.salary, item.employee) }
          : item,
      ),
    );
  }

  function openSalaryEditor(employeeId: string) {
    if (employeeId === selectedEmployeeId) return;

    const currentItem = employees.find(
      (item) => item.employee.id === selectedEmployeeId,
    );
    if (currentItem && hasSalaryDraftChanges(currentItem)) {
      if (!window.confirm('Discard unsaved salary changes and open another employee?')) {
        return;
      }
      discardDraft(currentItem.employee.id);
    }

    setSelectedEmployeeId(employeeId);
  }

  function closeSalaryEditor() {
    if (!selectedEmployeeId) return;

    const item = employees.find(
      (employee) => employee.employee.id === selectedEmployeeId,
    );
    if (item && hasSalaryDraftChanges(item)) {
      if (!window.confirm('Discard unsaved salary changes and close this salary?')) {
        return;
      }
      discardDraft(item.employee.id);
    }

    setSelectedEmployeeId(null);
  }

  function changePeriod(nextPeriod: string) {
    if (!nextPeriod || nextPeriod === period) return;

    if (
      hasDraftChanges &&
      !window.confirm('Discard unsaved salary changes and switch months?')
    ) {
      return;
    }

    setSelectedEmployeeId(null);
    setPeriod(nextPeriod);
  }

  const totals = useMemo(() => {
    const result = {
      paid: 0,
      paidCount: 0,
      unpaid: 0,
      unpaidCount: 0,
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

      if (item.salary.status === 'paid') {
        result.paid += amount;
        result.paidCount++;
      } else if (item.salary.status === 'unpaid') {
        result.unpaid += amount;
        result.unpaidCount++;
      } else {
        result.cancelled += amount;
      }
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

  const selectedIsBusy = selectedEmployee
    ? savingId === selectedEmployee.employee.id ||
      updatingId === selectedEmployee.employee.id ||
      deletingId === selectedEmployee.employee.id
    : false;
  const selectedIsPaid = selectedEmployee?.salary?.status === 'paid';
  const selectedDaysTotal = selectedEmployee
    ? Number(selectedEmployee.draft.fullDays) +
      Number(selectedEmployee.draft.halfDays) +
      Number(selectedEmployee.draft.garmentDays)
    : 0;
  const selectedHasInvalidDayTotal =
    Number.isFinite(selectedDaysTotal) && selectedDaysTotal > 31;

  return (
    <>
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

      <section className="salary-summary-grid" aria-label="Payroll summary">
        <article className="salary-summary-card salary-summary-paid">
          <span className="salary-summary-icon"><IconCheck size={16} /></span>
          <span className="salary-summary-label">Paid this month</span>
          <strong>{formatMoney(totals.paid)}</strong>
          <span className="salary-summary-caption">
            {totals.paidCount} {totals.paidCount === 1 ? 'employee' : 'employees'} paid
          </span>
        </article>

        <article className="salary-summary-card salary-summary-unpaid">
          <span className="salary-summary-icon"><IconWarning size={16} /></span>
          <span className="salary-summary-label">Awaiting payment</span>
          <strong>{formatMoney(totals.unpaid)}</strong>
          <span className="salary-summary-caption">
            {totals.unpaidCount} {totals.unpaidCount === 1 ? 'salary' : 'salaries'} unpaid
          </span>
        </article>

        <article className="salary-summary-card salary-summary-pending">
          <span className="salary-summary-icon"><IconReceipt size={16} /></span>
          <span className="salary-summary-label">Not prepared</span>
          <strong>{totals.notSaved}</strong>
          <span className="salary-summary-caption">Employees without a salary entry</span>
        </article>

        <article className="salary-summary-card salary-summary-projected">
          <span className="salary-summary-icon"><IconCalendar size={16} /></span>
          <span className="salary-summary-label">Draft estimate</span>
          <strong>{formatMoney(totals.projected)}</strong>
          <span className="salary-summary-caption">For unprepared salaries only</span>
        </article>
      </section>

      <section className="salary-sheet card" aria-busy={loading}>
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

        <div
          className="salary-status-filters"
          role="group"
          aria-label="Filter employees by salary status"
        >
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
        <p className="salary-mobile-hint">
          Scroll the salary sheet horizontally to reach attendance, rates, totals and actions.
        </p>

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
            <table className="salary-table" aria-label={`${periodLabel(period)} salary sheet`}>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Attendance</th>
                  <th className="salary-total-column">Salary amount</th>
                  <th>Status</th>
                  <th className="salary-actions-column">Salary details</th>
                </tr>
              </thead>

              <tbody>
                {filteredEmployees.map((item) => {
                  const { employee, salary, draft } = item;
                  const isDraftChanged = hasSalaryDraftChanges(item);
                  const totalCents =
                    salary && !isDraftChanged
                      ? moneyCents(salary.amount)
                      : calculateCents(draft);

                  return (
                    <tr
                      key={employee.id}
                      className={`salary-table-row ${salary?.status === 'paid' ? 'salary-row-paid' : ''}`}
                      onClick={() => openSalaryEditor(employee.id)}
                    >
                      <td>
                        <div className="salary-employee-info">
                          <span className="salary-employee-avatar">
                            {initials(employee.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="salary-employee-name block">
                              {employee.fullName}
                            </span>
                            <span className="salary-employee-meta block">
                              No. {employee.employeeNumber}
                            </span>
                            <span className="salary-employee-job block">
                              {employee.jobTitle || 'No job title'}
                            </span>
                          </span>
                        </div>
                      </td>

                      <td>
                        <div
                          className="salary-attendance-summary"
                          aria-label={`Attendance summary: ${employee.summary.fullDays} full days, ${employee.summary.halfDays} half days, ${employee.summary.garmentDays} garment days, ${employee.summary.absentDays} absent days`}
                        >
                          <span className="salary-attendance-chip salary-attendance-full">{employee.summary.fullDays} full</span>
                          <span className="salary-attendance-chip salary-attendance-half">{employee.summary.halfDays} half</span>
                          <span className="salary-attendance-chip salary-attendance-garment">{employee.summary.garmentDays} garment</span>
                          <span className="salary-attendance-chip salary-attendance-absent">{employee.summary.absentDays} absent</span>
                        </div>
                      </td>

                      <td className="salary-total-column">
                        <strong className="salary-total-value">{formatMoney(totalCents)}</strong>
                        <span className="salary-total-caption">
                          {isDraftChanged || !salary ? 'Draft estimate' : 'Saved amount'}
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
                      </td>

                      <td className="salary-actions-column">
                        <button
                          type="button"
                          className="btn-secondary btn-sm salary-open-button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openSalaryEditor(employee.id);
                          }}
                        >
                          {salary?.status === 'paid' ? 'View salary' : salary ? 'Edit salary' : 'Prepare salary'}
                          <IconChevronRight size={14} />
                        </button>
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
    <Modal
      open={Boolean(selectedEmployee)}
      onClose={closeSalaryEditor}
      title={selectedEmployee?.salary ? 'Salary details' : 'Prepare salary'}
      description={`Monthly payroll · ${periodLabel(period)}`}
      size="xl"
      closeDisabled={selectedIsBusy}
      footer={selectedEmployee ? (
        <div className="salary-editor-footer">
          <div className="salary-editor-management-actions">
            {selectedEmployee.salary?.status === 'unpaid' && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={selectedIsBusy}
                onClick={() => void updateStatus(selectedEmployee, 'paid')}
              >
                <IconCheck size={14} /> Mark paid
              </button>
            )}
            {selectedEmployee.salary?.status === 'paid' && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={selectedIsBusy}
                onClick={() => void updateStatus(selectedEmployee, 'unpaid')}
              >
                Mark unpaid
              </button>
            )}
            {selectedEmployee.salary?.status === 'cancelled' && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={selectedIsBusy}
                onClick={() => void updateStatus(selectedEmployee, 'unpaid')}
              >
                Restore
              </button>
            )}
            {selectedEmployee.salary && selectedEmployee.salary.status !== 'cancelled' && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                disabled={selectedIsBusy || selectedIsPaid}
                onClick={() => void updateStatus(selectedEmployee, 'cancelled')}
              >
                Cancel salary
              </button>
            )}
            {selectedEmployee.salary && !selectedIsPaid && (
              <button
                type="button"
                className="btn-ghost btn-sm salary-delete-button"
                disabled={selectedIsBusy}
                onClick={() => void deleteSalary(selectedEmployee)}
              >
                <IconTrash size={14} /> Delete
              </button>
            )}
          </div>
          <div className="salary-editor-form-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={closeSalaryEditor}
              disabled={selectedIsBusy}
            >
              {selectedIsPaid ? 'Close' : 'Cancel'}
            </button>
            {!selectedIsPaid && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => void saveSalary(selectedEmployee)}
                disabled={selectedIsBusy || selectedHasInvalidDayTotal}
              >
                {savingId === selectedEmployee.employee.id ? 'Saving…' : 'Save salary'}
              </button>
            )}
          </div>
        </div>
      ) : null}
    >
      {selectedEmployee && (
        <SalaryEditor
          item={selectedEmployee}
          period={period}
          readOnly={selectedIsPaid}
          busy={selectedIsBusy}
          invalidDayTotal={selectedHasInvalidDayTotal}
          updateDraft={updateDraft}
        />
      )}
    </Modal>
    </>
  );
}

function SalaryEditor({
  item,
  period,
  readOnly,
  busy,
  invalidDayTotal,
  updateDraft,
}: {
  item: SalaryEmployee;
  period: string;
  readOnly: boolean;
  busy: boolean;
  invalidDayTotal: boolean;
  updateDraft: (employeeId: string, field: keyof SalaryDraft, value: string) => void;
}) {
  const { employee, salary, draft } = item;
  const fullPay = (Number(draft.fullDays) || 0) * moneyCents(draft.fullDayRate);
  const halfPay = (Number(draft.halfDays) || 0) * moneyCents(draft.halfDayRate);
  const garmentPay = (Number(draft.garmentDays) || 0) * moneyCents(draft.garmentDayRate);
  const bonusPay = moneyCents(draft.bonus);
  const total = calculateCents(draft);
  const update = (field: keyof SalaryDraft) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    updateDraft(employee.id, field, event.target.value);

  return (
    <div className="salary-editor">
      {readOnly && (
        <div className="salary-readonly-notice">
          <IconCheck size={16} />
          This salary is marked paid. Salary details are read-only.
        </div>
      )}

      <section className="salary-editor-section salary-editor-employee-section">
        <div className="salary-editor-section-heading">
          <span>01</span>
          <div>
            <h3>Employee information</h3>
            <p>Payroll record for {periodLabel(period)}</p>
          </div>
        </div>
        <div className="salary-editor-employee">
          <div className="salary-editor-employee-avatar">{initials(employee.fullName)}</div>
          <div className="min-w-0">
            <strong>{employee.fullName}</strong>
            <p>{employee.employeeNumber} <span>·</span> {employee.jobTitle || 'No job title'}</p>
          </div>
          <span className={`salary-status salary-status-${salary?.status ?? 'new'}`}>
            {salary?.status === 'paid' && <IconCheck size={13} />}
            {salary?.status === 'unpaid' && <IconWarning size={13} />}
            {salary?.status === 'cancelled' && <IconX size={13} />}
            {statusLabel(salary?.status ?? null)}
          </span>
        </div>
      </section>

      <section className="salary-editor-section salary-editor-attendance-section">
        <div className="salary-editor-section-heading">
          <span>02</span>
          <div>
            <h3>Attendance details</h3>
            <p>Update payable days; absences are shown from attendance records.</p>
          </div>
        </div>
        <div className="salary-editor-fields salary-editor-attendance-fields">
          <label className="salary-editor-field salary-editor-attendance-full">
            <span>Full days</span>
            <input
              className="form-input"
              type="number"
              min="0"
              max="31"
              step="1"
              value={draft.fullDays}
              disabled={readOnly || busy}
              onChange={update('fullDays')}
            />
          </label>
          <label className="salary-editor-field salary-editor-attendance-half">
            <span>Half days</span>
            <input
              className="form-input"
              type="number"
              min="0"
              max="31"
              step="1"
              value={draft.halfDays}
              disabled={readOnly || busy}
              onChange={update('halfDays')}
            />
          </label>
          <label className="salary-editor-field salary-editor-attendance-garment">
            <span>Garment days</span>
            <input
              className="form-input"
              type="number"
              min="0"
              max="31"
              step="1"
              value={draft.garmentDays}
              disabled={readOnly || busy}
              onChange={update('garmentDays')}
            />
          </label>
          <div className="salary-editor-field salary-editor-absent salary-editor-attendance-absent">
            <span>Absent days</span>
            <strong>{employee.summary.absentDays}</strong>
          </div>
        </div>
        {invalidDayTotal && (
          <p className="salary-validation-hint">Full, half, and garment days cannot exceed 31 combined.</p>
        )}
      </section>

      <section className="salary-editor-section salary-editor-rates-section">
        <div className="salary-editor-section-heading">
          <span>03</span>
          <div>
            <h3>Salary rates</h3>
            <p>Enter the applicable rate and any additional bonus.</p>
          </div>
        </div>
        <div className="salary-editor-fields">
          <label className="salary-editor-field">
            Full-day rate
            <span className="salary-editor-input-prefix">
              <span>Rs.</span>
              <input
                className="form-input"
                type="number"
                min="0"
                max="9999999999.99"
                step="0.01"
                placeholder="0.00"
                value={draft.fullDayRate}
                disabled={readOnly || busy}
                onChange={update('fullDayRate')}
              />
            </span>
          </label>
          <label className="salary-editor-field">
            Half-day rate
            <span className="salary-editor-input-prefix">
              <span>Rs.</span>
              <input
                className="form-input"
                type="number"
                min="0"
                max="9999999999.99"
                step="0.01"
                placeholder="0.00"
                value={draft.halfDayRate}
                disabled={readOnly || busy}
                onChange={update('halfDayRate')}
              />
            </span>
          </label>
          <label className="salary-editor-field">
            Garment-day rate
            <span className="salary-editor-input-prefix">
              <span>Rs.</span>
              <input
                className="form-input"
                type="number"
                min="0"
                max="9999999999.99"
                step="0.01"
                placeholder="0.00"
                value={draft.garmentDayRate}
                disabled={readOnly || busy}
                onChange={update('garmentDayRate')}
              />
            </span>
          </label>
          <label className="salary-editor-field">
            Bonus
            <span className="salary-editor-input-prefix">
              <span>Rs.</span>
              <input
                className="form-input"
                type="number"
                min="0"
                max="9999999999.99"
                step="0.01"
                placeholder="0.00"
                value={draft.bonus}
                disabled={readOnly || busy}
                onChange={update('bonus')}
              />
            </span>
          </label>
        </div>
      </section>

      <section className="salary-editor-calculation salary-editor-calculation-section">
        <div className="salary-editor-section-heading">
          <span>04</span>
          <div>
            <h3>Salary calculation</h3>
            <p>Live estimate calculated using integer cents.</p>
          </div>
        </div>
        <dl className="salary-calculation-lines">
          <div><dt>{draft.fullDays || 0} full days × {formatMoney(moneyCents(draft.fullDayRate))}</dt><dd>{formatMoney(fullPay)}</dd></div>
          <div><dt>{draft.halfDays || 0} half days × {formatMoney(moneyCents(draft.halfDayRate))}</dt><dd>{formatMoney(halfPay)}</dd></div>
          <div><dt>{draft.garmentDays || 0} garment days × {formatMoney(moneyCents(draft.garmentDayRate))}</dt><dd>{formatMoney(garmentPay)}</dd></div>
          <div><dt>Bonus</dt><dd>{formatMoney(bonusPay)}</dd></div>
        </dl>
        <div className="salary-calculation-total">
          <span>{salary ? 'Salary total' : 'Estimated salary total'}</span>
          <strong>{formatMoney(total)}</strong>
        </div>
      </section>

      <section className="salary-editor-section salary-editor-notes-section">
        <div className="salary-editor-section-heading">
          <span>05</span>
          <div>
            <h3>Notes</h3>
            <p>Optional notes for this salary entry.</p>
          </div>
        </div>
        <label className="salary-editor-field">
          <span className="sr-only">Salary notes</span>
          <textarea
            className="form-input salary-editor-notes"
            rows={3}
            maxLength={2000}
            value={draft.notes}
            disabled={readOnly || busy}
            onChange={(event) => updateDraft(employee.id, 'notes', event.target.value)}
            placeholder="Add an optional note..."
          />
        </label>
      </section>
    </div>
  );
}
