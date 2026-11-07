import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { IconCalendar, IconCheck } from '../components/icons';
import '../styles/AttendancePage.css';

type AttendanceStatus = 'FULL_DAY' | 'HALF_DAY' | 'ABSENT';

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

  async function loadAttendance(showLoading = true) {
    if (showLoading) setLoading(true);

    try {
      const result = await api.get<AttendanceResponse>(
        `/attendance?month=${encodeURIComponent(month)}`,
      );

      setData(result);
      setDrafts({});
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to load attendance'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setDrafts({});
    void loadAttendance();

    // Reload when the selected month changes.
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

    setDrafts((previous) => ({
      ...previous,
      [key]: status,
    }));
  }

  const totals = useMemo(() => {
    const result = {
      fullDays: 0,
      halfDays: 0,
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

  return (
    <div className="attendance-page space-y-5">
      <PageHeader
        title="Employee Attendance"
        subtitle="Track daily attendance for all active employees. Attendance is independent of salary entries."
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
      <section className="card card-pad flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-xs">
          <label htmlFor="attendance-month" className="form-label">
            Attendance month
          </label>
          <input
            id="attendance-month"
            type="month"
            className="form-input"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            disabled={saving}
          />
          <p className="form-hint">
            Showing {monthLabel(month)} · All calendar days are included.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="attendance-legend attendance-full">
            Full day
          </span>
          <span className="attendance-legend attendance-half">
            Half day
          </span>
          <span className="attendance-legend attendance-absent">
            Absent
          </span>
          <span className="attendance-legend attendance-blank">
            Not recorded
          </span>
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
          label="Absent days"
          value={totals.absentDays}
          color="rose"
        />
        <SummaryCard
          label="Not recorded"
          value={totals.unrecordedDays}
          color="slate"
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
                  <th className="attendance-total-column">Absent</th>
                </tr>
              </thead>

              <tbody>
                {data.employees.map((employee) => {
                  let full = 0;
                  let half = 0;
                  let absent = 0;

                  const statuses = dates.map((date) => {
                    const status = getStatus(employee.id, date.date);

                    if (status === 'FULL_DAY') full++;
                    if (status === 'HALF_DAY') half++;
                    if (status === 'ABSENT') absent++;

                    return { ...date, status };
                  });

                  return (
                    <tr key={employee.id}>
                      <td className="attendance-employee-column">
                        <div className="attendance-employee-name">
                          {employee.fullName}
                        </div>
                        <div className="attendance-employee-meta">
                          {employee.employeeNumber}
                          {employee.jobTitle ? ` · ${employee.jobTitle}` : ''}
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
  color: 'emerald' | 'amber' | 'rose' | 'slate';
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
