import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { IconPlus, IconSearch, IconUsers } from '../components/icons';
import { useToast } from '../components/ui/Toast';

interface Student {
  id: string;
  studentNumber: string;
  barcode: string | null;
  fullName: string;
}

function compareNumericStrings(a: string, b: string) {
  const lhs = a.trim();
  const rhs = b.trim();
  const aNum = Number(lhs);
  const bNum = Number(rhs);

  if (Number.isFinite(aNum) && Number.isFinite(bNum) && lhs !== '' && rhs !== '') {
    return aNum - bNum;
  }

  return lhs.localeCompare(rhs, undefined, { numeric: true, sensitivity: 'base' });
}

export default function StudentsPage() {
  const { active, loading } = useCompany();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const previousCompanyId = useRef<string | undefined>(undefined);

  const [students, setStudents] = useState<Student[]>([]);
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [fetching, setFetching] = useState(true);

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
      const sorted = [...res.items].sort((a, b) => compareNumericStrings(a.studentNumber, b.studentNumber));
      setStudents(sorted);
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Failed to load students';
      toast.error(message);
    } finally {
      setFetching(false);
    }
  }

  useEffect(() => {
    setQ(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    if (previousCompanyId.current !== undefined && previousCompanyId.current !== active?.id) {
      setQ('');
    }

    previousCompanyId.current = active?.id;
  }, [active?.id]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, active?.id]);

  const filteredStudents = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return students;

    return students.filter((student) => {
      const haystacks = [student.studentNumber, student.barcode ?? '', student.fullName].join(' ').toLowerCase();
      return haystacks.includes(term);
    });
  }, [q, students]);

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading company…</div>;
  }

  if (!active) return <Navigate to="/" replace />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Students — ${active.name}`}
        subtitle="Manage student records and find students quickly."
      />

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
                <div className="h-8 w-8 rounded-full bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded bg-slate-100" />
                  <div className="h-3 w-24 rounded bg-slate-100" />
                </div>
                <div className="h-3 w-20 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : filteredStudents.length === 0 ? (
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
                {filteredStudents.map((student) => (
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
      </section>
    </div>
  );
}
