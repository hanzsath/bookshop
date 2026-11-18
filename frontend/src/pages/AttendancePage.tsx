import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { initials } from '../lib/companyColor';
import {
  IconCalendar,
  IconCheck,
  IconChevronRight,
  IconWarning,
} from '../components/icons';
import '../styles/AttendancePage.css';

type AttendanceStatus = 'FULL_DAY' | 'HALF_DAY' | 'GARMENT_DAY' | 'ABSENT';

interface AttendanceRecord {
  date: string;
  status: AttendanceStatus;
}

interface EmployeeAttendance {
  id: string;
  employeeNumber: string;
  fullName: string;
  jobTitle: string | null;
  attendance: AttendanceRecord[];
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
  employees: EmployeeAttendance[];
  summary: {
    fullDays: number;
    halfDays: number;
    garmentDays: number;
    absentDays: number;
    recordedDays: number;
    unrecordedDays: number;
  };
}

interface AttendanceEntry {
  employeeId: string;
  date: string;
  status: AttendanceStatus | null;
}

type Drafts = Record<string, AttendanceStatus | null>;

function currentMonth(): string {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
  ].join('-');
}

function shiftMonth(month: string, offset: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(year, monthNumber - 1 + offset, 1);

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);

  return new Date(year, monthNumber - 1, 1).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
  });
}

function dateKey(employeeId: string, date: string): string {
  return `${employeeId}:${date}`;
}

function statusLabel(status: AttendanceStatus | null): string {
  if (status === 'FULL_DAY') return 'Full day';
  if (status === 'HALF_DAY') return 'Half day';
  if (status === 'GARMENT_DAY') return 'Garment day';
  if (status === 'ABSENT') return 'Absent';
  return 'Not recorded';
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function AttendancePage() {
  const toast = useToast();

  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState<AttendanceResponse | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const loadVersion = useRef(0);

  async function loadAttendance(showLoading = true) {
    const version = ++loadVersion.current;
    if (showLoading) setLoading(true);
    setLoadError(false);

    try {
      const result = await api.get<AttendanceResponse>(
        `/attendance?month=${encodeURIComponent(month)}`,
      );

      if (version !== loadVersion.current) return;
      setData(result);
      setDrafts({});
    } catch (error: unknown) {
      if (version !== loadVersion.current) return;
      setLoadError(true);
      toast.error(getErrorMessage(error, 'Failed to load attendance'));
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    setDrafts({});
    void loadAttendance();
    return () => { loadVersion.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const dates = useMemo(() => {
    if (!data) return [];

    const [year, monthNumber] = month.split('-').map(Number);

    return Array.from({ length: data.daysInMonth }, (_, index) => {
      const day = index + 1;
      const date = new Date(year, monthNumber - 1, day);

      return {
        day,
        date: `${month}-${String(day).padStart(2, '0')}`,
        weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
      };
    });
  }, [data, month]);

  const savedAttendance = useMemo(() => {
    const result = new Map<string, AttendanceStatus>();

    for (const employee of data?.employees ?? []) {
      for (const record of employee.attendance) {
        result.set(
          dateKey(employee.id, record.date),
          record.status,
        );
      }
    }

    return result;
  }, [data]);

  function getStatus(
    employeeId: string,
    date: string,
  ): AttendanceStatus | null {
    const key = dateKey(employeeId, date);

    if (Object.prototype.hasOwnProperty.call(drafts, key)) {
      return drafts[key];
    }

    return savedAttendance.get(key) ?? null;
  }

  function updateStatus(
    employeeId: string,
    date: string,
    status: AttendanceStatus | null,
  ) {
    const key = dateKey(employeeId, date);

    setDrafts((previous) => {
      const next = { ...previous };
      const savedStatus = savedAttendance.get(key) ?? null;

      if (status === savedStatus) delete next[key];
      else next[key] = status;

      return next;
    });
  }

  const totals = useMemo(() => {
    const result = {
      fullDays: 0,
      halfDays: 0,
      garmentDays: 0,
      absentDays: 0,
      unrecordedDays: 0,
    };

    if (!data) return result;

    for (const employee of data.employees) {
      for (const date of dates) {
        const key = dateKey(employee.id, date.date);

        const status = Object.prototype.hasOwnProperty.call(drafts, key)
          ? drafts[key]
          : savedAttendance.get(key) ?? null;

        if (status === 'FULL_DAY') result.fullDays++;
        else if (status === 'HALF_DAY') result.halfDays++;
        else if (status === 'GARMENT_DAY') result.garmentDays++;
        else if (status === 'ABSENT') result.absentDays++;
        else result.unrecordedDays++;
      }
    }

    return result;
  }, [data, dates, drafts, savedAttendance]);

  const changesCount = Object.keys(drafts).length;

  async function saveChanges() {
    if (!data || changesCount === 0 || saving) return;

    const entries: AttendanceEntry[] = Object.entries(drafts).map(
      ([key, status]) => {
        const separator = key.indexOf(':');

        return {
          employeeId: key.slice(0, separator),
          date: key.slice(separator + 1),
          status,
        };
      },
    );

    setSaving(true);

    try {
      await api.put('/attendance/bulk', {
        month,
        entries,
      });

      toast.success(
        `${entries.length} attendance change(s) saved successfully`,
      );

      await loadAttendance(false);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to save attendance'));
    } finally {
      setSaving(false);
    }
  }

  function discardChanges() {
    setDrafts({});
  }

  function changeMonth(nextMonth: string) {
    if (nextMonth === month) return;

    if (
      changesCount > 0 &&
      !window.confirm('Discard unsaved attendance changes and switch months?')
    ) {
      return;
    }

    loadVersion.current += 1;
    setLoading(true);
    setMonth(nextMonth);
  }

  return (
    <div className="attendance-page space-y-6">
      <PageHeader
        title="Employee Attendance"
        subtitle="Record daily attendance for active employees."
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={saveChanges}
            disabled={loading || saving || changesCount === 0}
          >
            <IconCheck size={16} />
            {saving ? 'Saving...' : `Save changes${changesCount ? ` (${changesCount})` : ''}`}
          </button>
        }
      />

      {/* Month selector */}
      <section className="attendance-toolbar rounded-2xl border border-slate-200/80 bg-white shadow-card">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--color-primary-soft)] text-[var(--color-primary-text)] ring-1 ring-[var(--color-primary-border)]">
              <IconCalendar size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                Attendance register
              </p>
              <h2 className="mt-1 truncate text-lg font-semibold text-slate-900">
                {monthLabel(month)}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                aria-label="Previous month"
                title="Previous month"
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900 hover:shadow-sm disabled:opacity-50"
                onClick={() => changeMonth(shiftMonth(month, -1))}
                disabled={saving}
              >
                <IconChevronRight size={16} className="rotate-180" />
              </button>
              <button
                type="button"
                className="h-8 rounded-lg px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900 hover:shadow-sm disabled:opacity-40"
                onClick={() => changeMonth(currentMonth())}
                disabled={saving || month === currentMonth()}
              >
                This month
              </button>
              <button
                type="button"
                aria-label="Next month"
                title="Next month"
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900 hover:shadow-sm disabled:opacity-50"
                onClick={() => changeMonth(shiftMonth(month, 1))}
                disabled={saving}
              >
                <IconChevronRight size={16} />
              </button>
            </div>

            <label className="sr-only" htmlFor="attendance-month">
              Choose attendance month
            </label>
            <input
              id="attendance-month"
              type="month"
              className="form-input h-10 w-[164px] bg-white text-sm font-medium"
              value={month}
              onChange={(event) => {
                if (event.target.value) changeMonth(event.target.value);
              }}
              disabled={saving}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 px-5 py-3">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Status
          </span>
          <span className="attendance-legend attendance-full">Full day</span>
          <span className="attendance-legend attendance-half">Half day</span>
          <span className="attendance-legend attendance-garment">Garment day</span>
          <span className="attendance-legend attendance-absent">Absent</span>
          <span className="attendance-legend attendance-blank">Not recorded</span>
        </div>
      </section>

      {/* Monthly summary */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label="Full days"
          value={totals.fullDays}
          color="emerald"
        />
        <SummaryCard
          label="Half days"
          value={totals.halfDays}
          color="amber"
        />
        <SummaryCard
          label="Garment days"
          value={totals.garmentDays}
          color="violet"
        />
        <SummaryCard
          label="Absent days"
          value={totals.absentDays}
          color="rose"
        />
      </section>

      {/* Attendance calendar */}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Daily attendance
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {data?.employees.length ?? 0} active employee(s) · {data?.daysInMonth ?? 0} calendar days
            </p>
          </div>

          {changesCount > 0 && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={discardChanges}
              disabled={saving}
            >
              Discard changes
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-3 p-6" aria-label="Loading attendance">
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="flex animate-pulse gap-3">
                <div className="h-10 w-44 shrink-0 rounded-lg bg-slate-100" />
                <div className="h-10 flex-1 rounded-lg bg-slate-100" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center px-5 py-12 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--color-danger-soft)] text-[var(--color-danger-text)] ring-1 ring-[var(--color-danger-border)]">
              <IconWarning size={20} />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              Attendance could not be loaded
            </p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
              Check your connection, then try loading this month again.
            </p>
            <button
              type="button"
              className="btn-secondary btn-sm mt-4"
              onClick={() => void loadAttendance()}
            >
              Try again
            </button>
          </div>
        ) : !data || data.employees.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={32} />}
            title="No active employees"
            description="Add or activate employees to start recording attendance."
          />
        ) : (
          <div className="attendance-scroll">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th className="attendance-employee-column">
                    Employee
                  </th>

                  {dates.map((date) => (
                    <th
                      key={date.date}
                      className={date.isWeekend ? 'attendance-weekend' : ''}
                    >
                      <span className="attendance-day-number">
                        {date.day}
                      </span>
                      <span className="attendance-weekday">
                        {date.weekday}
                      </span>
                    </th>
                  ))}

                  <th className="attendance-total-column">Full</th>
                  <th className="attendance-total-column">Half</th>
                  <th className="attendance-total-column">Garment</th>
                  <th className="attendance-total-column">Absent</th>
                </tr>
              </thead>

              <tbody>
                {data.employees.map((employee) => {
                  let full = 0;
                  let half = 0;
                  let garment = 0;
                  let absent = 0;

                  const statuses = dates.map((date) => {
                    const status = getStatus(employee.id, date.date);

                    if (status === 'FULL_DAY') full++;
                    if (status === 'HALF_DAY') half++;
                    if (status === 'GARMENT_DAY') garment++;
                    if (status === 'ABSENT') absent++;

                    return { ...date, status };
                  });

                  return (
                    <tr key={employee.id}>
                      <td className="attendance-employee-column">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="attendance-employee-avatar">
                            {initials(employee.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="attendance-employee-name block">
                              {employee.fullName}
                            </span>
                            <span className="attendance-employee-meta block">
                              {employee.employeeNumber}
                              {employee.jobTitle ? ` · ${employee.jobTitle}` : ''}
                            </span>
                          </span>
                        </div>
                      </td>

                      {statuses.map((item) => (
                        <td
                          key={item.date}
                          className={item.isWeekend ? 'attendance-weekend' : ''}
                        >
                          <select
                            aria-label={`${employee.fullName}, ${item.date}`}
                            title={`${employee.fullName} · ${item.date} · ${statusLabel(item.status)}`}
                            className={`attendance-cell-select ${
                              item.status === 'FULL_DAY'
                                ? 'attendance-full'
                                : item.status === 'HALF_DAY'
                                  ? 'attendance-half'
                                  : item.status === 'GARMENT_DAY'
                                    ? 'attendance-garment'
                                    : item.status === 'ABSENT'
                                      ? 'attendance-absent'
                                      : 'attendance-blank'
                            }`}
                            value={item.status ?? ''}
                            onChange={(event) => {
                              const value = event.target.value;

                              updateStatus(
                                employee.id,
                                item.date,
                                value
                                  ? (value as AttendanceStatus)
                                  : null,
                              );
                            }}
                            disabled={saving}
                          >
                            <option value="">—</option>
                            <option value="FULL_DAY">Full</option>
                            <option value="HALF_DAY">Half</option>
                            <option value="GARMENT_DAY">Garment</option>
                            <option value="ABSENT">Absent</option>
                          </select>
                        </td>
                      ))}

                      <td className="attendance-total-cell attendance-full-total">
                        {full}
                      </td>
                      <td className="attendance-total-cell attendance-half-total">
                        {half}
                      </td>
                      <td className="attendance-total-cell attendance-garment-total">
                        {garment}
                      </td>
                      <td className="attendance-total-cell attendance-absent-total">
                        {absent}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && data && data.employees.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Select a status in each cell. A dash means no attendance record has been saved.
              {changesCount > 0 && (
                <span className="ml-1 font-semibold text-brand-700">
                  {changesCount} unsaved change(s).
                </span>
              )}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: 'emerald' | 'amber' | 'violet' | 'rose' | 'slate';
}) {
  return (
    <div className={`attendance-summary-card attendance-summary-${color}`}>
      <p className="text-xs font-medium">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">
        {value.toLocaleString()}
      </p>
      <p className="mt-1 text-[10px] opacity-70">
        Employee / calendar-day totals
      </p>
    </div>
  );
}
