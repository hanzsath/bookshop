import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import {
  IconPlus,
  IconReceipt,
  IconCheck,
  IconX,
  IconTrash,
  IconWarning,
} from '../components/icons';

interface Employee {
  id: string;
  employeeNumber: string;
  fullName: string;
  isActive: boolean;
}

type Status = 'unpaid' | 'paid' | 'cancelled';

interface SalaryRow {
  id: string;
  employeeId: string;
  salaryPeriod: string;
  daysWorked: number;
  dailyRate: string;
  amount: string;
  status: Status;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
  employee: Employee;
  enterer: { id: string; displayName: string };
}

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function periodLabel(p: string): string {
  const [y, m] = p.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
  });
}

export default function SalariesPage() {
  const toast = useToast();
  const [period, setPeriod] = useState(currentPeriod());
  const [statusFilter, setStatusFilter] = useState<Status | 'all'>('all');
  const [rows, setRows] = useState<SalaryRow[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  // entry modal
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryForm, setEntryForm] = useState({
    employeeId: '',
    daysWorked: 0,
    dailyRate: 0,
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  // delete confirm
  const [delTarget, setDelTarget] = useState<SalaryRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      const params = new URLSearchParams();
      params.set('period', period);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const [salaries, emps] = await Promise.all([
        api.get<SalaryRow[]>(`/salaries?${params.toString()}`),
        api.get<Employee[]>('/employees?filter=active'),
      ]);
      setRows(salaries);
      setEmployees(emps);
    } catch (e: any) {
      toast.error(e.message || 'Failed to load salaries');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, statusFilter]);

  const totals = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    for (const r of rows) {
      const amt = Number(r.amount);
      if (r.status === 'paid') paid += amt;
      else if (r.status === 'unpaid') unpaid += amt;
    }
    return { paid, unpaid };
  }, [rows]);

  function openEntry(prefill?: SalaryRow) {
    if (prefill) {
      setEntryForm({
        employeeId: prefill.employeeId,
        daysWorked: prefill.daysWorked,
        dailyRate: Number(prefill.dailyRate),
        notes: prefill.notes ?? '',
      });
    } else {
      setEntryForm({ employeeId: '', daysWorked: 0, dailyRate: 0, notes: '' });
    }
    setEntryOpen(true);
  }

  async function submitEntry() {
    if (!entryForm.employeeId) {
      toast.error('Select an employee');
      return;
    }
    setSaving(true);
    try {
      await api.post('/salaries', {
        employeeId: entryForm.employeeId,
        salaryPeriod: period,
        daysWorked: entryForm.daysWorked,
        dailyRate: entryForm.dailyRate,
        notes: entryForm.notes.trim() || null,
      });
      toast.success('Salary entry saved');
      setEntryOpen(false);
      await load();
    } catch (e: any) {
      toast.error(e.message || 'Failed to save salary');
    } finally {
      setSaving(false);
    }
  }

  async function markStatus(row: SalaryRow, status: Status) {
    try {
      await api.patch(`/salaries/${row.id}/status`, { status });
      toast.success(status === 'paid' ? 'Marked as paid' : status === 'unpaid' ? 'Marked as unpaid' : 'Cancelled');
      await load();
    } catch (e: any) {
      toast.error(e.message || 'Failed to update status');
    }
  }

  async function submitDelete() {
    if (!delTarget) return;
    setDeleting(true);
    try {
      await api.del(`/salaries/${delTarget.id}`);
      toast.success('Salary entry deleted');
      setDelTarget(null);
      await load();
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete');
      setDelTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  // Employees without a salary entry this month
  const employeesWithoutEntry = employees.filter(
    (e) => !rows.some((r) => r.employeeId === e.id)
  );

  const canSaveEntry = entryForm.employeeId && entryForm.daysWorked >= 0 && entryForm.dailyRate > 0 && !saving;
  const previewAmount = entryForm.daysWorked * entryForm.dailyRate;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salaries"
        subtitle="Monthly salary entries — computed as days worked × daily rate."
        actions={
          <button className="btn-primary" onClick={() => openEntry()}>
            <IconPlus size={16} /> Add salary entry
          </button>
        }
      />

      {/* Month picker + status filter */}
      <div className="card card-pad flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="sm:w-56">
          <label className="form-label">Month</label>
          <input
            type="month"
            className="form-input"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
        </div>
        <div className="sm:w-56">
          <label className="form-label">Status</label>
          <select
            className="form-input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as Status | 'all')}
          >
            <option value="all">All</option>
            <option value="unpaid">Unpaid</option>
            <option value="paid">Paid</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="flex-1 flex flex-wrap gap-2 sm:justify-end">
          <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm">
            <span className="text-emerald-700">Paid:</span>{' '}
            <strong className="text-emerald-800 tabular-nums">Rs {totals.paid.toFixed(2)}</strong>
          </div>
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm">
            <span className="text-amber-700">Unpaid:</span>{' '}
            <strong className="text-amber-800 tabular-nums">Rs {totals.unpaid.toFixed(2)}</strong>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        {loading ? (
          <div className="space-y-3 p-6" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-4">
                <div className="h-4 flex-1 rounded bg-slate-100" />
                <div className="h-4 w-20 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<IconReceipt size={32} />}
            title={`No salary entries for ${periodLabel(period)}`}
            description="Add a salary entry to get started."
            action={
              <button className="btn-secondary btn-sm" onClick={() => openEntry()}>
                <IconPlus size={14} /> Add salary entry
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th className="table-num">Days</th>
                  <th className="table-num">Rate</th>
                  <th className="table-num">Amount</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th className="w-56 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="text-sm font-medium text-slate-900">
                        {r.employee.fullName}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {r.employee.employeeNumber}
                      </div>
                    </td>
                    <td className="table-num tabular-nums">{r.daysWorked}</td>
                    <td className="table-num tabular-nums">Rs {Number(r.dailyRate).toFixed(2)}</td>
                    <td className="table-num tabular-nums font-semibold">
                      Rs {Number(r.amount).toFixed(2)}
                    </td>
                    <td>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                          r.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'cancelled'
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {r.status === 'paid' && <IconCheck size={12} />}
                        {r.status === 'cancelled' && <IconX size={12} />}
                        {r.status === 'paid' ? 'Paid' : r.status === 'cancelled' ? 'Cancelled' : 'Unpaid'}
                      </span>
                    </td>
                    <td className="max-w-[200px] truncate text-xs text-slate-600">
                      {r.notes || '—'}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        {r.status === 'unpaid' && (
                          <button className="btn-primary btn-sm" onClick={() => markStatus(r, 'paid')}>
                            <IconCheck size={12} /> Mark paid
                          </button>
                        )}
                        {r.status === 'paid' && (
                          <button className="btn-ghost btn-sm" onClick={() => markStatus(r, 'unpaid')}>
                            Unmark
                          </button>
                        )}
                        {r.status !== 'cancelled' && (
                          <button className="btn-ghost btn-sm" onClick={() => markStatus(r, 'cancelled')}>
                            Cancel
                          </button>
                        )}
                        {r.status !== 'paid' && (
                          <>
                            <button className="btn-ghost btn-sm" onClick={() => openEntry(r)}>
                              Edit
                            </button>
                            <button
                              className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                              onClick={() => setDelTarget(r)}
                            >
                              <IconTrash size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Employee quick-add helpers */}
      {!loading && employeesWithoutEntry.length > 0 && (
        <div className="card card-pad">
          <h3 className="text-sm font-semibold text-slate-800">Employees without an entry this month</h3>
          <p className="mt-1 text-xs text-slate-500">
            {employeesWithoutEntry.length} employee(s) have no salary entry for {periodLabel(period)} yet.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {employeesWithoutEntry.map((e) => (
              <button
                key={e.id}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 hover:border-brand-300 hover:bg-brand-50/30"
                onClick={() => {
                  setEntryForm({
                    employeeId: e.id,
                    daysWorked: 0,
                    dailyRate: 0,
                    notes: '',
                  });
                  setEntryOpen(true);
                }}
              >
                <IconPlus size={12} className="mr-1 inline" />
                {e.fullName}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Entry modal */}
      <Modal
        open={entryOpen}
        onClose={() => !saving && setEntryOpen(false)}
        title="Salary entry"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setEntryOpen(false)} disabled={saving}>Cancel</button>
            <button className="btn-primary" onClick={submitEntry} disabled={!canSaveEntry}>
              {saving ? 'Saving…' : 'Save entry'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="form-label">Month</label>
            <input className="form-input" value={periodLabel(period)} disabled />
          </div>
          <div>
            <label className="form-label">Employee <span className="text-red-500">*</span></label>
            <select
              className="form-input"
              value={entryForm.employeeId}
              onChange={(e) => setEntryForm({ ...entryForm, employeeId: e.target.value })}
            >
              <option value="">— Select employee —</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeNumber})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Days worked <span className="text-red-500">*</span></label>
              <input
                type="number"
                min={0}
                max={31}
                className="form-input"
                value={entryForm.daysWorked}
                onChange={(e) => setEntryForm({ ...entryForm, daysWorked: parseInt(e.target.value || '0', 10) })}
              />
            </div>
            <div>
              <label className="form-label">Daily rate (LKR) <span className="text-red-500">*</span></label>
              <input
                type="number"
                min={0}
                step="0.01"
                className="form-input"
                value={entryForm.dailyRate}
                onChange={(e) => setEntryForm({ ...entryForm, dailyRate: parseFloat(e.target.value || '0') })}
              />
            </div>
          </div>
          <div>
            <label className="form-label">Notes (optional)</label>
            <input
              className="form-input"
              value={entryForm.notes}
              onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })}
              maxLength={500}
            />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Amount (auto-calculated)</span>
              <strong className="tabular-nums text-slate-900">Rs {previewAmount.toFixed(2)}</strong>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {entryForm.daysWorked} days × Rs {entryForm.dailyRate.toFixed(2)}
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete confirm */}
      <Modal
        open={!!delTarget}
        onClose={() => !deleting && setDelTarget(null)}
        title="Delete salary entry?"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setDelTarget(null)} disabled={deleting}>Cancel</button>
            <button className="btn-danger" onClick={submitDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </>
        }
      >
        {delTarget && (
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
              <IconWarning size={18} className="mt-0.5 shrink-0" />
              <div>Only unpaid entries can be deleted. Paid salaries are permanent for record-keeping.</div>
            </div>
            <div>
              <div className="text-slate-500">Employee</div>
              <div className="mt-0.5 font-medium text-slate-900">{delTarget.employee.fullName}</div>
              <div className="mt-1 text-xs text-slate-500">
                {periodLabel(delTarget.salaryPeriod)} — Rs {Number(delTarget.amount).toFixed(2)} ({delTarget.status})
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
