
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { initials } from '../lib/companyColor';
import { getStudentDisplayName } from '../lib/student-name';
import {
  IconSearch,
  IconReceipt,
  IconUsers,
  IconChevronRight,
} from './icons';

interface StudentHit {
  kind: 'student';
  id: string;
  fullName: string;
  studentNumber: string;
  phone?: string | null;
  company: { code: string; name: string };
}

interface SaleHit {
  kind: 'sale';
  id: string;
  saleNumber: string;
  grandTotal: number;
  status: string;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    studentNumber: string;
    company: { code: string; name: string };
  };
}

type Hit = StudentHit | SaleHit;

interface SearchResults {
  students: StudentHit[];
  sales: SaleHit[];
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { active } = useCompany();

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);

  const inputId = useId();
  const listboxId = useId();

  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [isMac, setIsMac] = useState(false);

  const flatHits: Hit[] = results
    ? [...results.students, ...results.sales]
    : [];

  const showDropdown = open && q.trim().length > 0;
  const shortcut = isMac ? '⌘ K' : 'Ctrl K';

  // Detect the platform for the shortcut hint.
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform));
  }, []);

  // Ctrl+K / Cmd+K focuses search.
  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }

      if (
        event.key === 'Escape' &&
        wrapperRef.current?.contains(document.activeElement)
      ) {
        setOpen(false);
        inputRef.current?.blur();
      }
    }

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Close the results when clicking outside.
  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', onPointerDown);

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  // Search with a short debounce and ignore stale responses.
  useEffect(() => {
    const query = q.trim();
    const requestId = ++requestIdRef.current;

    if (!query) {
      setResults(null);
      setLoading(false);
      setSearchError(false);
      return;
    }

    setLoading(true);
    setSearchError(false);

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: query,
          limit: '8',
        });

        if (active?.id) {
          params.set('companyId', active.id);
        }

        const data = await api.get<SearchResults>(
          `/search?${params.toString()}`
        );

        if (requestId !== requestIdRef.current) return;

        setResults(data);
        setHighlight(0);
      } catch {
        if (requestId !== requestIdRef.current) return;

        setResults({ students: [], sales: [] });
        setSearchError(true);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [q, active?.id]);

  // Reset results and keyboard selection when the company changes.
  useEffect(() => {
    setResults(null);
    setHighlight(0);
    setSearchError(false);
  }, [active?.id]);

  function closeSearch() {
    setOpen(false);
    setQ('');
    setResults(null);
    setSearchError(false);
    inputRef.current?.blur();
  }

  function goTo(hit: Hit) {
    if (hit.kind === 'student') {
      navigate(`/students?q=${encodeURIComponent(hit.studentNumber)}`);
    } else {
      navigate(`/sales/${hit.id}`);
    }

    closeSearch();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      if (!showDropdown || flatHits.length === 0) return;

      event.preventDefault();
      setHighlight((current) =>
        Math.min(current + 1, flatHits.length - 1)
      );
    } else if (event.key === 'ArrowUp') {
      if (!showDropdown || flatHits.length === 0) return;

      event.preventDefault();
      setHighlight((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter') {
      if (!showDropdown || flatHits.length === 0 || loading) return;

      event.preventDefault();

      const selected = flatHits[highlight];
      if (selected) goTo(selected);
    }
  }

  function renderStudent(student: StudentHit) {
    const index = flatHits.indexOf(student);
    const selected = index === highlight;

    return (
      <button
        key={student.id}
        id={`${listboxId}-option-${index}`}
        type="button"
        role="option"
        aria-selected={selected}
        onMouseEnter={() => setHighlight(index)}
        onClick={() => goTo(student)}
        className={`flex w-full items-center gap-3 px-3 py-2.5
          text-left outline-none transition-colors
          ${
            selected
              ? 'bg-brand-50'
              : 'hover:bg-slate-50'
          }`}
      >
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center
            rounded-xl border border-slate-200/70
            bg-slate-100 text-xs font-semibold text-slate-600"
        >
          {initials(getStudentDisplayName(student.fullName))}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-800">
            {getStudentDisplayName(student.fullName)}
          </span>

          <span className="mt-0.5 block truncate text-[11px] text-slate-500">
            <span className="font-mono">{student.studentNumber}</span>
            {' · '}
            {student.company.code}
            {student.phone ? ` · ${student.phone}` : ''}
          </span>
        </span>

        <IconUsers
          size={16}
          aria-hidden="true"
          className="shrink-0 text-slate-300"
        />
      </button>
    );
  }

  function renderSale(sale: SaleHit) {
    const index = flatHits.indexOf(sale);
    const selected = index === highlight;

    return (
      <button
        key={sale.id}
        id={`${listboxId}-option-${index}`}
        type="button"
        role="option"
        aria-selected={selected}
        onMouseEnter={() => setHighlight(index)}
        onClick={() => goTo(sale)}
        className={`flex w-full items-center gap-3 px-3 py-2.5
          text-left outline-none transition-colors
          ${
            selected
              ? 'bg-brand-50'
              : 'hover:bg-slate-50'
          }`}
      >
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center
            rounded-xl border border-slate-200/70
            bg-slate-100 text-slate-500"
        >
          <IconReceipt size={16} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-700">
              {sale.saleNumber}
            </span>

            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px]
                font-semibold capitalize ${
                  sale.status === 'void'
                    ? 'bg-red-50 text-red-700'
                    : sale.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                }`}
            >
              {sale.status}
            </span>
          </span>

          <span className="mt-1 block truncate text-[11px] text-slate-500">
            {getStudentDisplayName(sale.student.fullName)}
            {' · Rs '}
            {sale.grandTotal.toLocaleString('en-LK', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        </span>

        <IconChevronRight
          size={15}
          aria-hidden="true"
          className="shrink-0 text-slate-300"
        />
      </button>
    );
  }

  return (
    <div ref={wrapperRef} className="relative w-full">
      <label htmlFor={inputId} className="sr-only">
        Search students and invoices
      </label>

      <div className="relative">
        <IconSearch
          size={17}
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2
            -translate-y-1/2 text-slate-400 transition-colors
            peer-focus:text-brand-600"
        />

        <input
          id={inputId}
          ref={inputRef}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-activedescendant={
            showDropdown && flatHits[highlight]
              ? `${listboxId}-option-${highlight}`
              : undefined
          }
          autoComplete="off"
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search students, invoices..."
          className="peer h-10 w-full rounded-xl
            border border-slate-200/90 bg-slate-50/80
            py-2 pl-10 pr-16 text-sm text-slate-800
            shadow-sm shadow-slate-900/[0.02]
            outline-none transition duration-150
            placeholder:text-slate-400
            hover:border-slate-300 hover:bg-white
            focus:border-brand-500 focus:bg-white
            focus:ring-4 focus:ring-brand-500/10"
        />

        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5
            top-1/2 -translate-y-1/2 rounded-md
            border border-slate-200 bg-white px-1.5 py-1
            font-mono text-[10px] font-medium text-slate-400
            shadow-sm"
        >
          {shortcut}
        </kbd>
      </div>

      {showDropdown && (
        <div
          className="absolute left-0 right-0 top-full z-50 mt-2
            min-w-[280px] overflow-hidden rounded-2xl
            border border-slate-200/90 bg-white
            shadow-[0_16px_48px_-16px_rgba(15,23,42,0.22)]
            ring-1 ring-slate-900/[0.03]"
        >
          <div className="flex items-center justify-between
            border-b border-slate-100 px-3.5 py-2.5">
            <span className="text-[10px] font-semibold uppercase
              tracking-[0.12em] text-slate-400">
              Search results
            </span>

            <span className="text-[10px] text-slate-400">
              {active?.code ?? 'All companies'}
            </span>
          </div>

          {loading && (
            <div
              role="status"
              className="flex items-center justify-center gap-2
                px-4 py-6 text-xs text-slate-500"
            >
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full
                  border-2 border-slate-200 border-t-brand-600"
              />
              Searching...
            </div>
          )}

          {!loading && searchError && (
            <div role="status" className="px-4 py-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Search unavailable
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Check your connection and try again.
              </p>
            </div>
          )}

          {!loading && !searchError && flatHits.length === 0 && (
            <div className="px-4 py-7 text-center">
              <span
                aria-hidden="true"
                className="mx-auto grid h-9 w-9 place-items-center
                  rounded-xl bg-slate-50 text-slate-400"
              >
                <IconSearch size={17} />
              </span>

              <p className="mt-2 text-sm font-medium text-slate-700">
                No results found
              </p>

              <p className="mt-1 break-words text-xs text-slate-500">
                Nothing matched &ldquo;{q.trim()}&rdquo;
              </p>
            </div>
          )}

          {!loading && !searchError && flatHits.length > 0 && (
            <div
              id={listboxId}
              role="listbox"
              aria-label="Search results"
              className="max-h-[min(420px,60vh)] overflow-y-auto py-1.5"
            >
              {results && results.students.length > 0 && (
                <div>
                  <div className="px-3.5 pb-1 pt-2 text-[10px]
                    font-semibold uppercase tracking-[0.12em]
                    text-slate-400">
                    Students
                  </div>

                  {results.students.map(renderStudent)}
                </div>
              )}

              {results && results.sales.length > 0 && (
                <div>
                  {results.students.length > 0 && (
                    <div className="mx-3 my-1.5 border-t border-slate-100" />
                  )}

                  <div className="px-3.5 pb-1 pt-2 text-[10px]
                    font-semibold uppercase tracking-[0.12em]
                    text-slate-400">
                    Invoices & sales
                  </div>

                  {results.sales.map(renderSale)}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 border-t
            border-slate-100 bg-slate-50/70 px-3.5 py-2">
            <span className="text-[10px] text-slate-400">
              Navigate
            </span>

            <span className="flex items-center gap-1">
              <kbd className="rounded border border-slate-200 bg-white
                px-1 py-0.5 font-mono text-[10px] text-slate-500">
                ↑
              </kbd>
              <kbd className="rounded border border-slate-200 bg-white
                px-1 py-0.5 font-mono text-[10px] text-slate-500">
                ↓
              </kbd>
            </span>

            <span className="text-[10px] text-slate-400">
              Select
            </span>

            <kbd className="rounded border border-slate-200
              bg-white px-1.5 py-0.5 font-mono text-[10px]
              text-slate-500">
              Enter
            </kbd>

            <span className="ml-auto text-[10px] text-slate-400">
              Esc to close
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

