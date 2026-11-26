import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { IconPlus, IconSearch, IconUsers } from '../components/icons';
import { useToast } from '../components/ui/Toast';
import './StudentsPages.css';

interface Student {
  id: string;
  studentNumber: string;
  barcode: string | null;
  fullName: string;
}

const PAGE_SIZE_OPTIONS = [20, 50, 100];
const DEFAULT_PAGE_SIZE = 50;

export default function StudentsPage() {
  const { active, loading } = useCompany();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const previousCompanyId = useRef<string | undefined>(undefined);

  const [students, setStudents] = useState<Student[]>([]);
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [fetching, setFetching] = useState(true);
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    setQ(searchParams.get('q') ?? '');
    setOffset(0);
  }, [searchParams]);

  useEffect(() => {
    if (previousCompanyId.current !== undefined && previousCompanyId.current !== active?.id) {
      setQ('');
      setOffset(0);
      setStudents([]);
      setTotal(0);
    }

    previousCompanyId.current = active?.id;
  }, [active?.id]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    if (!active) {
      setStudents([]);
      setTotal(0);
      setFetching(false);
      return () => {
        cancelled = true;
      };
    }

    setFetching(true);
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({
        companyId: active.id,
        limit: String(pageSize),
        offset: String(offset),
      });
      const search = q.trim();
      if (search) params.set('q', search);

      try {
        const response = await api.get<{
          items: Student[];
          total: number;
          limit: number;
          offset: number;
        }>(`/students?${params.toString()}`, { signal: controller.signal });

        if (cancelled) return;
        const lastOffset = response.total === 0
          ? 0
          : Math.floor((response.total - 1) / pageSize) * pageSize;
        if (offset > 0 && offset > lastOffset) {
          setOffset(lastOffset);
          return;
        }
        setStudents(response.items);
        setTotal(response.total);
      } catch (error: unknown) {
        if (cancelled || controller.signal.aborted) return;
        setStudents([]);
        setTotal(0);
        toast.error(error instanceof Error ? error.message : 'Failed to load students');
      } finally {
        if (!cancelled) setFetching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, active?.id, offset, pageSize]);

  const firstResult = total === 0 ? 0 : offset + 1;
  const lastResult = Math.min(offset + students.length, total);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading company…</div>;
  }

  if (!active) return <Navigate to="/" replace />;

  return (
    <div className="students-page space-y-5">
      <PageHeader
        title={`Students — ${active.name}`}
        subtitle="Manage student records and find students quickly."
      />

      {active.permissions?.includes('students:edit') && (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => navigate('/students/new')}
          className="btn-primary justify-center"
        >
          <IconPlus size={16} />
          Add Student
        </button>
      </div>
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Student directory</h2>
            <p className="mt-0.5 text-xs text-slate-500">Search by student number, barcode or name.</p>
          </div>

          <div className="relative w-full sm:max-w-sm">
            <IconSearch
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              className="form-input pl-9 pr-9"
              placeholder="Student number, barcode or name..."
              aria-label="Search students by number, barcode or name"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setOffset(0);
                }}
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
                <div className="h-8 w-8 rounded-full bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded bg-slate-100" />
                  <div className="h-3 w-24 rounded bg-slate-100" />
                </div>
                <div className="h-3 w-20 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : students.length === 0 ? (
          <EmptyState
            icon={<IconUsers size={32} />}
            title={q.trim() ? 'No students found' : 'No students yet'}
            description={
              q.trim()
                ? 'Try another student number, barcode or name.'
                : 'Add your first student using the Add Student button.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Student Number</th>
                  <th>Barcode</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id}>
                    <td className="font-mono text-slate-700">{student.studentNumber}</td>
                    <td className="font-mono text-slate-600">
                      {student.barcode || <span className="text-slate-400">Not assigned</span>}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/students/${student.id}`)}
                        className="btn-secondary btn-sm"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!fetching && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            <p className="text-xs text-slate-500">
              Showing {firstResult}–{lastResult} of {total} records
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="students-page-size" className="text-xs text-slate-500">
                Per page
              </label>
              <select
                id="students-page-size"
                className="form-input h-9 w-[84px] py-1 text-xs"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setOffset(0);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                disabled={fetching || currentPage <= 1}
              >
                Previous
              </button>
              <span className="min-w-[88px] text-center text-xs text-slate-600">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setOffset((current) => current + pageSize)}
                disabled={fetching || currentPage >= totalPages}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
