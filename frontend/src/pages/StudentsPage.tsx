
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { initials } from '../lib/companyColor';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { IconPlus, IconUsers, IconSearch } from '../components/icons';
import { useToast } from '../components/ui/Toast';

interface Student {
  id: string;
  studentNumber: string;
  fullName: string;
  phone?: string | null;
}

export default function StudentsPage() {
  const { active, loading } = useCompany();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const previousCompanyId = useRef<string | undefined>(undefined);

  const [students, setStudents] = useState<Student[]>([]);
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [form, setForm] = useState({
    studentNumber: '',
    fullName: '',
    phone: '',
  });
  const [err, setErr] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function load(showLoading = true) {
    if (!active) {
      setStudents([]);
      setFetching(false);
      return;
    }

    if (showLoading) setFetching(true);

    try {
      const res = await api.get<{ items: Student[] }>(
        `/students?companyId=${encodeURIComponent(active.id)}&q=${encodeURIComponent(q)}`,
      );
      setStudents(res.items);
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Failed to load students';
      toast.error(message);
    } finally {
      setFetching(false);
    }
  }

  // Keep the search synchronized with URL searches, including header searches.
  useEffect(() => {
    setQ(searchParams.get('q') ?? '');
  }, [searchParams]);

  // Preserve the initial URL search, but clear it when switching companies.
  useEffect(() => {
    if (previousCompanyId.current !== undefined &&
        previousCompanyId.current !== active?.id) {
      setQ('');
    }

    previousCompanyId.current = active?.id;
  }, [active?.id]);

  useEffect(() => {
    void load();
    // Reload whenever the search or active company changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, active?.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);

    if (!active) return;

    const studentNumber = form.studentNumber.trim();
    const fullName = form.fullName.trim();

    if (!studentNumber || !fullName) {
      setErr('Student number and full name are required.');
      return;
    }

    setSubmitting(true);

    try {
      await api.post('/students', {
        companyId: active.id,
        studentNumber,
        fullName,
        phone: form.phone.trim() || null,
      });

      setForm({
        studentNumber: '',
        fullName: '',
        phone: '',
      });

      await load();
      toast.success('Student added successfully');
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Failed to add student';
      setErr(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading company…</div>;
  }

  if (!active) return <Navigate to="/" replace />;

  const phoneCount = students.filter((student) => student.phone?.trim()).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Students — ${active.name}`}
        subtitle="Manage student records and find students quickly."
      />

      {/* Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="card card-pad flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <IconUsers size={21} />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-slate-500">
              {q.trim() ? 'Matching students' : 'Students displayed'}
            </p>
            <p className="text-2xl font-semibold tracking-tight text-slate-900">
              {fetching ? '—' : students.length.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="card card-pad flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <IconPlus size={21} />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-slate-500">With phone numbers</p>
            <p className="text-2xl font-semibold tracking-tight text-slate-900">
              {fetching ? '—' : phoneCount.toLocaleString()}
            </p>
          </div>
        </div>
      </div>

      {/* Add student */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
            <IconPlus size={18} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Add a student
            </h2>
            <p className="text-xs text-slate-500">
              Add a student record to {active.name}.
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
          <div>
            <label className="form-label" htmlFor="student-number">
              Student number <span className="text-red-500">*</span>
            </label>
            <input
              id="student-number"
              className="form-input"
              placeholder="e.g. 2026-001"
              value={form.studentNumber}
              onChange={(e) =>
                setForm({ ...form, studentNumber: e.target.value })
              }
              maxLength={50}
              required
              autoComplete="off"
            />
            <p className="form-hint">The student's unique number.</p>
          </div>

          <div>
            <label className="form-label" htmlFor="student-name">
              Full name <span className="text-red-500">*</span>
            </label>
            <input
              id="student-name"
              className="form-input"
              placeholder="Enter full name"
              value={form.fullName}
              onChange={(e) =>
                setForm({ ...form, fullName: e.target.value })
              }
              maxLength={200}
              required
              autoComplete="name"
            />
          </div>

          <div>
            <label className="form-label" htmlFor="student-phone">
              Phone number
            </label>
            <input
              id="student-phone"
              className="form-input"
              placeholder="Optional"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              maxLength={30}
              autoComplete="tel"
              inputMode="tel"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full justify-center disabled:cursor-not-allowed disabled:opacity-60"
            >
              <IconPlus size={16} />
              {submitting ? 'Adding student…' : 'Add student'}
            </button>
          </div>

          {err && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 sm:col-span-2 lg:col-span-4"
            >
              {err}
            </div>
          )}
        </form>
      </section>

      {/* Student list */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Student directory
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Search by student number, name or phone.
            </p>
          </div>

          <div className="relative w-full sm:max-w-sm">
            <IconSearch
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              className="form-input pl-9 pr-9"
              placeholder="Search students…"
              aria-label="Search students by number, name or phone"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <span className="text-lg leading-none">×</span>
              </button>
            )}
          </div>
        </div>

        {fetching ? (
          <div className="space-y-4 p-5 sm:p-6" aria-label="Loading students">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-full bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-40 max-w-full rounded bg-slate-100" />
                  <div className="h-3 w-24 rounded bg-slate-100" />
                </div>
                <div className="hidden h-3 w-28 rounded bg-slate-100 sm:block" />
              </div>
            ))}
          </div>
        ) : students.length === 0 ? (
          <EmptyState
            icon={<IconUsers size={32} />}
            title={q.trim() ? 'No students found' : 'No students yet'}
            description={
              q.trim()
                ? 'Try another name, student number or phone number.'
                : 'Add the first student using the form above.'
            }
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-500 sm:px-5">
              <span>
                Showing <strong className="font-semibold text-slate-700">{students.length}</strong>{' '}
                {students.length === 1 ? 'student' : 'students'}
              </span>
              {q.trim() && (
                <span className="max-w-[55%] truncate">
                  Search: <strong className="font-medium text-slate-700">{q}</strong>
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Student number</th>
                    <th>Phone</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-100">
                            {initials(student.fullName)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-800">
                              {student.fullName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-400 sm:hidden">
                              {student.studentNumber}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="table-mono text-slate-600">
                        {student.studentNumber}
                      </td>
                      <td className="text-slate-600">
                        {student.phone ? (
                          <a
                            href={`tel:${student.phone}`}
                            className="whitespace-nowrap transition hover:text-indigo-600"
                          >
                            {student.phone}
                          </a>
                        ) : (
                          <span className="text-slate-400">Not provided</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

