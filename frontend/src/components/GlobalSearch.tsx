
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
import {
  IconSearch,
  IconReceipt,
  IconChevronRight,
  IconX,
} from './icons';
import { useAuth } from '../lib/auth';

interface SaleHit {
  kind: 'sale';
  id: string;
  saleNumber: string;
  grandTotal: number | string;
  status: string;
  createdAt: string;
  student: {
    studentNumber: string;
    barcode: string | null;
  };
}

interface SearchResults {
  sales: SaleHit[];
  total?: number;
  hasMore?: boolean;
  truncated?: boolean;
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { active } = useCompany();
  const { user } = useAuth();
  const isViewer = user?.role === 'viewer';

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const paginationControllerRef = useRef<AbortController | null>(null);
  const submitImmediatelyRef = useRef(false);

  const inputId = useId();
  const listboxId = useId();

  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [submitVersion, setSubmitVersion] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const flatHits: SaleHit[] = results?.sales ?? [];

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

    const controller = new AbortController();
    paginationControllerRef.current?.abort();
    paginationControllerRef.current = null;
    setLoadingMore(false);

    if (!active?.id) {
      setResults({ sales: [] });
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: query,
          limit: isViewer ? '10' : '8',
        });

        params.set('companyId', active.id);

        if (isViewer) params.set('offset', '0');

        const data = await api.get<SearchResults>(
          `/search?${params.toString()}`,
          { signal: controller.signal },
        );

        if (controller.signal.aborted || requestId !== requestIdRef.current) return;

        setResults(data);
        setHighlight(0);
      } catch {
        if (controller.signal.aborted || requestId !== requestIdRef.current) return;

        setResults({ sales: [] });
        setSearchError(true);
      } finally {
        if (!controller.signal.aborted && requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    }, submitImmediatelyRef.current ? 0 : 220);
    submitImmediatelyRef.current = false;

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, active?.id, isViewer, submitVersion]);

  // Reset results and keyboard selection when the company changes.
  useEffect(() => {
    setResults(null);
    setHighlight(0);
    setSearchError(false);
    paginationControllerRef.current?.abort();
    paginationControllerRef.current = null;
    setLoadingMore(false);
  }, [active?.id]);

  function closeSearch() {
    setOpen(false);
    setQ('');
    setResults(null);
    setSearchError(false);
    setLoadingMore(false);
    paginationControllerRef.current?.abort();
    paginationControllerRef.current = null;
    inputRef.current?.blur();
  }

  async function loadMore() {
    if (!isViewer || !active?.id || !results?.hasMore || loadingMore) return;
    const companyId = active.id;
    const query = q.trim();
    const requestId = requestIdRef.current;
    const controller = new AbortController();
    paginationControllerRef.current?.abort();
    paginationControllerRef.current = controller;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ q: query, companyId, limit: '10', offset: String(results.sales.length) });
      const data = await api.get<SearchResults>(`/search?${params.toString()}`, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== requestIdRef.current || active?.id !== companyId) return;
      setResults((current) => current && current.sales.length === results.sales.length
        ? { ...data, sales: [...current.sales, ...data.sales] }
        : current);
    } catch {
      if (!controller.signal.aborted && requestId === requestIdRef.current) setSearchError(true);
    } finally {
      if (paginationControllerRef.current === controller) paginationControllerRef.current = null;
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  function goTo(hit: SaleHit) {
    navigate(`/sales/${hit.id}`);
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
      event.preventDefault();
      if (loading) {
        if (isViewer && q.trim()) {
          submitImmediatelyRef.current = true;
          setSubmitVersion((version) => version + 1);
        }
        return;
      }
      const selected = showDropdown ? flatHits[highlight] : undefined;
      if (selected) {
        goTo(selected);
      } else if (isViewer && q.trim()) {
        submitImmediatelyRef.current = true;
        setOpen(true);
        setSubmitVersion((version) => version + 1);
      }
    }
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
        className={`global-search-result flex w-full items-center gap-3 px-3 py-2.5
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
            <span className="font-medium">Student No:</span>{' '}
            <span className="font-mono">{sale.student.studentNumber}</span>
            {' · '}
            <span className="font-medium">Barcode:</span>{' '}
            <span className="font-mono">{sale.student.barcode || '—'}</span>
          </span>

          <span className="mt-0.5 block truncate text-[11px] text-slate-500">
            {new Intl.DateTimeFormat('en-LK', {
              dateStyle: 'medium',
              timeZone: 'Asia/Colombo',
            }).format(new Date(sale.createdAt))}
            {' · Rs '}
            {Number(sale.grandTotal).toLocaleString('en-LK', {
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
    <div ref={wrapperRef} className="global-search-shell relative w-full">
      <label htmlFor={inputId} className="sr-only">
        Search invoices by student number or barcode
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
          placeholder={isViewer ? 'Search barcode or student number...' : 'Student number or barcode...'}
          className="global-search-input peer h-11 w-full rounded-xl
            border border-slate-200/90 bg-slate-50/80
            py-2 pl-10 pr-16 text-sm text-slate-800
            shadow-sm shadow-slate-900/[0.02]
            outline-none transition duration-150
            placeholder:text-slate-400
            hover:border-slate-300 hover:bg-white
            focus:border-brand-500 focus:bg-white
            focus:ring-4 focus:ring-brand-500/10"
        />

          {q ? <button
            type="button"
            aria-label="Clear search"
            title="Clear search"
            onClick={() => {
              setQ('');
              setResults(null);
              setSearchError(false);
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
          ><IconX size={15} /></button> : <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5
            top-1/2 -translate-y-1/2 rounded-md
            border border-slate-200 bg-white px-1.5 py-1
            font-mono text-[10px] font-medium text-slate-400
            shadow-sm"
        >
          {shortcut}
          </kbd>}
      </div>

      {showDropdown && (
        <div
          className="global-search-dropdown motion-slide-in absolute left-0 right-0 top-full z-50 mt-2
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
                No invoices found.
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
              {results && results.sales.length > 0 && (
                <div>
                  <div className="px-3.5 pb-1 pt-2 text-[10px]
                    font-semibold uppercase tracking-[0.12em]
                    text-slate-400">
                    Invoices
                  </div>

                  {results.sales.map(renderSale)}
                </div>
              )}
            </div>
          )}

          {isViewer && !loading && !searchError && results?.hasMore && (
            <div className="border-t border-slate-100 px-3 py-2 text-center">
              <button type="button" onClick={() => void loadMore()} disabled={loadingMore}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-60">
                {loadingMore ? 'Loading more…' : 'Show more invoices'}
              </button>
            </div>
          )}
          {isViewer && !loading && results?.truncated && (
            <p className="border-t border-slate-100 px-3 py-2 text-center text-[11px] text-slate-500">Result limit reached. Refine the identifier to see more invoices.</p>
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

