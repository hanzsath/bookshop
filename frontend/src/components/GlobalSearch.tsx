import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { useAuth } from '../lib/auth';
import {
  completeUiSuggestion,
  buildSmartSearchUrl,
  detectUiSearchMode,
  formatColomboDate,
  formatExactLkr,
  getUiSuggestions,
  removeUiCommand,
  tokenizeUiCommands,
  type UiAutocompleteSuggestion,
} from '../lib/smart-search-ui';
import { IconSearch, IconReceipt, IconChevronRight, IconX } from './icons';
import SmartSearchDetail, { type SmartDetailSelection } from './SmartSearchDetail';
import './GlobalSearch.css';

interface OrdinarySaleHit {
  kind: 'sale'; id: string; saleNumber: string; grandTotal: number | string;
  status: string; createdAt: string;
  student: { studentNumber: string; barcode: string | null };
}
interface OrdinaryResults { sales: OrdinarySaleHit[]; total?: number; hasMore?: boolean; truncated?: boolean }
interface SmartCompany { id: string; code: string; name: string }
interface SmartStudent { id: string; barcode: string | null; studentNumber: string; fullName: string }
interface SmartSaleHit {
  type: 'sale'; id: string; saleNumber: string; company: SmartCompany; student: SmartStudent;
  amounts: { subtotal: string; packingCharge: string; grandTotal: string };
  status: string; createdBy: { username: string; displayName: string };
  createdAt: string; completedAt: string | null;
}
interface SmartStudentHit { type: 'student'; id: string; company: SmartCompany; student: SmartStudent }
type SmartRecord = SmartSaleHit | SmartStudentHit;
interface InvestigationStudent { id: string; studentNumber: string; barcode: string | null; fullName: string; isActive: boolean; companyId?: string; companyCode?: string; companyName?: string; company?: SmartCompany; saleState?: string; registeredAt?: string }
interface InvestigationSale { id: string; saleNumber: string; grandTotal: string; createdAt: string; createdBy: { username: string; displayName: string } }
interface InvestigationGroup {
  id: string; category: 'duplicateBarcode' | 'multipleCompletedSales' | 'missingSale' | 'missingBarcode'; title: string;
  summary: { barcode?: string; recordCount?: number; companyCount?: number; completedSaleCount?: number; student?: InvestigationStudent };
  members: Array<InvestigationStudent | InvestigationSale>;
  memberPagination: { page: number; limit: number; hasMore: boolean };
}
type SmartResult = SmartRecord | InvestigationGroup;
interface SmartResults {
  category: 'sales' | 'students' | 'duplicateBarcode' | 'multipleCompletedSales' | 'missingSale' | 'missingBarcode'; records: SmartResult[];
  pagination: { page: number; limit: number; hasMore: boolean; total?: number };
  scope: { kind: 'all' } | { kind: 'companies'; companyCodes: string[]; resolved: boolean };
}
interface ApiFailure extends Error { status?: number; body?: { code?: string; error?: string; details?: unknown } }

const PAGE_LIMIT = 25;

function errorText(error: unknown): string {
  const failure = error as ApiFailure;
  if (failure.status === 401) return 'Your session has expired. Sign in again to continue.';
  if (failure.status === 403) return 'Your account is not authorized to use Smart Search.';
  if (failure.status === 501 || failure.body?.code === 'SMART_SEARCH_FEATURE_UNAVAILABLE') return 'This investigation command is not available yet.';
  if (failure.status === 422 && failure.body?.code === 'AMBIGUOUS_COMPANY') return 'More than one company matched. Use explicit company codes, such as company:ALPHA1,ALPHA2.';
  if (failure.status === 422 && failure.body?.code === 'UNKNOWN_COMPANY') return 'One or more company values could not be resolved. Check the company code or name.';
  if (failure.status === 400 && failure.body?.code === 'INVALID_SMART_SEARCH') {
    const details = Array.isArray(failure.body.details) ? failure.body.details as Array<{ message?: unknown }> : [];
    const message = details.find((detail) => typeof detail.message === 'string')?.message;
    return typeof message === 'string' ? message : 'Check the command syntax and values, then try again.';
  }
  return 'Search is temporarily unavailable. Check your connection and try again.';
}

function isAuthorizationFailure(error: unknown): boolean {
  const status = (error as ApiFailure)?.status;
  return status === 401 || status === 403;
}

function chipText(key: string, value: string): string {
  if (key === 'amount' || key === 'subtotal' || key === 'packing') return `${key}: ${value}`;
  if (key === 'name' && value.includes(' ')) return `${key}: "${value}"`;
  return `${key}: ${value}`;
}

function formatOrdinaryAmount(value: number | string): string {
  const text = String(value);
  return /^\d+(?:\.\d{1,2})?$/.test(text) ? formatExactLkr(text) : `Rs ${text}`;
}

function scopeFromInput(query: string): string {
  const token = tokenizeUiCommands(query).tokens.find(({ key }) => key === 'company');
  if (!token) return 'All companies';
  return token.value.toLowerCase() === 'all' ? 'All companies' : `Company filter: ${token.value}`;
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { active, companies } = useCompany();
  const { user } = useAuth();
  const isViewer = user?.role === 'viewer';
  const isSuperadmin = user?.role === 'superadmin';

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const ordinaryRequestId = useRef(0);
  const smartRequestId = useRef(0);
  const smartController = useRef<AbortController | null>(null);
  const paginationController = useRef<AbortController | null>(null);
  const selectedSmartResultId = useRef<string | null>(null);
  const submitImmediately = useRef(false);
  const queryRef = useRef('');
  const composingRef = useRef(false);
  const inputId = useId();
  const listboxId = useId();
  const panelId = useId();

  const [query, setQuery] = useState('');
  const [ordinaryResults, setOrdinaryResults] = useState<OrdinaryResults | null>(null);
  const [smartResults, setSmartResults] = useState<SmartResults | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [submitVersion, setSubmitVersion] = useState(0);
  const [smartPage, setSmartPage] = useState(1);
  const [selectedSmartRecord, setSelectedSmartRecord] = useState<SmartDetailSelection | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [suggestionEnabled, setSuggestionEnabled] = useState(false);
  const [isMac, setIsMac] = useState(false);

  const searchMode = detectUiSearchMode(query, user?.role);
  const ordinaryHits = ordinaryResults?.sales ?? [];
  const smartTokens = useMemo(() => tokenizeUiCommands(query), [query]);
  const currentSuggestions: UiAutocompleteSuggestion[] = useMemo(() => {
    if (!isSuperadmin || !open || !suggestionEnabled) return [];
    return getUiSuggestions(query, companies.map(({ code, name }) => ({ code, name })))
      .filter(({ value }) => value.toLowerCase() !== query.trim().split(/\s/).at(-1)?.toLowerCase());
  }, [companies, isSuperadmin, open, query, suggestionEnabled]);
  const smartScope = smartResults?.scope.kind === 'all'
    ? 'All companies'
    : smartResults?.scope.kind === 'companies' && smartResults.scope.resolved
      ? `Companies: ${smartResults.scope.companyCodes.join(', ')}`
      : smartResults?.scope.kind === 'companies'
        ? 'No matching companies'
        : scopeFromInput(query);

  useEffect(() => { setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform)); }, []);

  // Avoid stale privileged data surviving logout, user changes, or role changes.
  useEffect(() => {
    ordinaryRequestId.current++;
    smartRequestId.current++;
    smartController.current?.abort();
    paginationController.current?.abort();
    setSmartResults(null);
    setOrdinaryResults(null);
    setExpandedGroups(new Set());
    setSelectedSmartRecord(null);
    selectedSmartResultId.current = null;
    setSearchError('');
    setLoading(false);
    setLoadingMore(false);
  }, [user?.id, user?.role]);

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (!inputRef.current?.getClientRects().length) return;
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
        setSuggestionEnabled(true);
      }
      if (event.key === 'Escape' && wrapperRef.current?.contains(document.activeElement)) {
        setOpen(false);
        setSuggestionEnabled(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
        setSuggestionEnabled(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // The legacy ordinary request lifecycle is retained: same route, scope, limits,
  // Viewer pagination, 220ms debounce, cancellation, and stale-response guard.
  useEffect(() => {
    const value = query.trim();
    const requestId = ++ordinaryRequestId.current;
    if (!value || searchMode === 'smart') {
      setOrdinaryResults(null);
      setLoading(false);
      if (searchMode !== 'smart') setSearchError('');
      return;
    }
    setSearchError('');
    setLoading(true);
    const controller = new AbortController();
    paginationController.current?.abort();
    paginationController.current = null;
    setLoadingMore(false);
    if (!active?.id) {
      setOrdinaryResults({ sales: [] });
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: value, limit: isViewer ? '10' : '8' });
        params.set('companyId', active.id);
        if (isViewer) params.set('offset', '0');
        const data = await api.get<OrdinaryResults>(`/search?${params.toString()}`, { signal: controller.signal });
        if (controller.signal.aborted || requestId !== ordinaryRequestId.current) return;
        setOrdinaryResults(data);
        setHighlight(0);
      } catch {
        if (controller.signal.aborted || requestId !== ordinaryRequestId.current) return;
        setOrdinaryResults({ sales: [] });
        setSearchError('Search unavailable. Check your connection and try again.');
      } finally {
        if (!controller.signal.aborted && requestId === ordinaryRequestId.current) setLoading(false);
      }
    }, submitImmediately.current ? 0 : 220);
    submitImmediately.current = false;
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, active?.id, isViewer, searchMode, submitVersion]);

  // A command edit invalidates and cancels prior Smart Search pages.
  useEffect(() => {
    smartRequestId.current++;
    smartController.current?.abort();
    smartController.current = null;
    paginationController.current?.abort();
    paginationController.current = null;
    setSmartResults(null);
    setSmartPage(1);
    setLoadingMore(false);
    if (searchMode === 'smart') {
      setSearchError('');
      setLoading(false);
    }
  }, [query, user?.id, user?.role]);

  useEffect(() => { setSelectedSmartRecord(null); selectedSmartResultId.current = null; }, [query]);

  useEffect(() => {
    setOrdinaryResults(null);
    setHighlight(0);
    paginationController.current?.abort();
    paginationController.current = null;
    setLoadingMore(false);
  }, [active?.id]);

  async function submitSmartSearch() {
    if (!isSuperadmin || searchMode !== 'smart' || loading || composingRef.current) return;
    const expression = query.trim();
    const tokenization = tokenizeUiCommands(expression);
    if (tokenization.error || !tokenization.tokens.length) {
      setSearchError(tokenization.error ?? 'Enter a command to search.');
      setSmartResults(null);
      return;
    }
    const requestId = ++smartRequestId.current;
    setExpandedGroups(new Set());
    smartController.current?.abort();
    const controller = new AbortController();
    smartController.current = controller;
    setLoading(true);
    setSearchError('');
    setSmartResults(null);
    setSmartPage(1);
    try {
      const data = await api.get<SmartResults>(buildSmartSearchUrl(expression, 1, PAGE_LIMIT), { signal: controller.signal });
      if (controller.signal.aborted || requestId !== smartRequestId.current || queryRef.current.trim() !== expression || user?.role !== 'superadmin') return;
      setSmartResults(data);
      setSmartPage(1);
      setHighlight(0);
    } catch (error) {
      if (controller.signal.aborted || requestId !== smartRequestId.current || user?.role !== 'superadmin') return;
      setSmartResults(null);
      setSearchError(errorText(error));
    } finally {
      if (!controller.signal.aborted && requestId === smartRequestId.current) setLoading(false);
    }
  }

  async function loadMoreSmart() {
    if (!smartResults?.pagination.hasMore || loadingMore || !isSuperadmin) return;
    const expression = query.trim();
    const page = smartPage + 1;
    const requestId = smartRequestId.current;
    const controller = new AbortController();
    paginationController.current?.abort();
    paginationController.current = controller;
    setLoadingMore(true);
    try {
      const data = await api.get<SmartResults>(buildSmartSearchUrl(expression, page, PAGE_LIMIT), { signal: controller.signal });
      if (controller.signal.aborted || requestId !== smartRequestId.current || queryRef.current.trim() !== expression || user?.role !== 'superadmin') return;
      setSmartResults((current) => current && current.category === data.category
        ? { ...data, records: [...current.records, ...data.records] }
        : current);
      setSmartPage(page);
    } catch (error) {
      if (!controller.signal.aborted && requestId === smartRequestId.current) {
        if (isAuthorizationFailure(error)) {
          setSmartResults(null);
          setExpandedGroups(new Set());
          setSelectedSmartRecord(null);
        }
        setSearchError(errorText(error));
      }
    } finally {
      if (paginationController.current === controller) paginationController.current = null;
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  async function loadMoreGroup(group: InvestigationGroup) {
    if (!isSuperadmin || loadingMore || !group.memberPagination.hasMore) return;
    const expression = query.trim();
    const requestId = smartRequestId.current;
    const controller = new AbortController();
    paginationController.current?.abort(); paginationController.current = controller;
    setLoadingMore(true);
    try {
      const data = await api.get<SmartResults>(buildSmartSearchUrl(expression, 1, PAGE_LIMIT, {
        groupId: group.id, memberPage: group.memberPagination.page + 1, memberLimit: group.memberPagination.limit,
      }), { signal: controller.signal });
      if (controller.signal.aborted || requestId !== smartRequestId.current || queryRef.current.trim() !== expression || user?.role !== 'superadmin') return;
      const nextGroup = data.records.find((record): record is InvestigationGroup => 'memberPagination' in record);
      if (!nextGroup) return;
      setSmartResults((current) => current ? { ...current, records: current.records.map((record) =>
        'memberPagination' in record && record.id === nextGroup.id
          ? { ...nextGroup, members: [...record.members, ...nextGroup.members] }
          : record) } : current);
    } catch (error) {
      if (!controller.signal.aborted && requestId === smartRequestId.current) {
        if (isAuthorizationFailure(error)) {
          setSmartResults(null);
          setExpandedGroups(new Set());
          setSelectedSmartRecord(null);
        }
        setSearchError(errorText(error));
      }
    } finally {
      if (paginationController.current === controller) paginationController.current = null;
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  function closeSearch() {
    setOpen(false);
    setSuggestionEnabled(false);
    setQuery('');
    queryRef.current = '';
    setSmartResults(null);
    setOrdinaryResults(null);
    setExpandedGroups(new Set());
    setSearchError('');
    smartController.current?.abort();
    paginationController.current?.abort();
  }

  function goToOrdinary(hit: OrdinarySaleHit) {
    navigate(`/sales/${hit.id}`);
    closeSearch();
  }

  const showPanel = open && (query.trim().length > 0 || suggestionEnabled);
  const showInitialCommands = isSuperadmin && suggestionEnabled && !query.trim();
  const visibleSmartTokens = !smartTokens.error ? smartTokens.tokens : [];
  const ordinarySelected = searchMode !== 'smart' && ordinaryHits[highlight];

  function chooseSuggestion(suggestion: UiAutocompleteSuggestion) {
    const next = completeUiSuggestion(query, suggestion.value);
    queryRef.current = next;
    setQuery(next);
    setHighlight(0);
    setSuggestionEnabled(true);
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || composingRef.current) return;
    if (event.key === 'ArrowDown' && currentSuggestions.length > 0) {
      event.preventDefault();
      setHighlight((index) => (index + 1) % currentSuggestions.length);
      return;
    }
    if (event.key === 'ArrowUp' && currentSuggestions.length > 0) {
      event.preventDefault();
      setHighlight((index) => (index - 1 + currentSuggestions.length) % currentSuggestions.length);
      return;
    }
    if (event.key === 'ArrowDown' && searchMode === 'smart' && smartResults?.records.length) {
      event.preventDefault(); setHighlight((index) => Math.min(index + 1, smartResults.records.length - 1)); return;
    }
    if (event.key === 'ArrowUp' && searchMode === 'smart' && smartResults?.records.length) {
      event.preventDefault(); setHighlight((index) => Math.max(index - 1, 0)); return;
    }
    if (event.key === 'Tab' && currentSuggestions.length > 0 && isSuperadmin) {
      event.preventDefault();
      chooseSuggestion(currentSuggestions[highlight] ?? currentSuggestions[0]);
      return;
    }
    if (event.key === 'Enter') {
      if (currentSuggestions.length > 0) {
        event.preventDefault();
        chooseSuggestion(currentSuggestions[highlight] ?? currentSuggestions[0]);
        return;
      }
      event.preventDefault();
      if (searchMode === 'smart') {
        const selected = smartResults?.records[highlight];
        if (selected && 'memberPagination' in selected) {
          setExpandedGroups((current) => { const next = new Set(current); next.has(selected.id) ? next.delete(selected.id) : next.add(selected.id); return next; });
          return;
        }
        if (selected && 'type' in selected) { selectedSmartResultId.current = `${listboxId}-option-${highlight}`; setSelectedSmartRecord({ type: selected.type, id: selected.id }); return; }
        void submitSmartSearch();
        return;
      }
      if (loading) {
        if (isViewer && query.trim()) { submitImmediately.current = true; setSubmitVersion((version) => version + 1); }
        return;
      }
      if (ordinarySelected) {
        goToOrdinary(ordinarySelected);
      } else if (isViewer && query.trim()) {
        submitImmediately.current = true;
        setOpen(true);
        setSubmitVersion((version) => version + 1);
      }
    }
    if (event.key === 'ArrowDown' && searchMode !== 'smart' && ordinaryHits.length > 0) {
      event.preventDefault();
      setHighlight((index) => Math.min(index + 1, ordinaryHits.length - 1));
    } else if (event.key === 'ArrowUp' && searchMode !== 'smart' && ordinaryHits.length > 0) {
      event.preventDefault();
      setHighlight((index) => Math.max(index - 1, 0));
    }
  }

  function renderOrdinarySale(sale: OrdinarySaleHit, index: number) {
    return <button key={sale.id} id={`${listboxId}-option-${index}`} role="option" aria-selected={index === highlight}
      type="button" className={`global-search-result ${index === highlight ? 'is-highlighted' : ''}`}
      onMouseEnter={() => setHighlight(index)} onClick={() => goToOrdinary(sale)}>
      <span className="global-search-result-icon" aria-hidden="true"><IconReceipt size={16} /></span>
      <span className="global-search-result-copy">
        <span className="global-search-result-heading"><strong>{sale.saleNumber}</strong><span className={`search-status search-status-${sale.status}`}>{sale.status}</span></span>
        <span className="global-search-result-meta">Student No: <code>{sale.student.studentNumber}</code> · Barcode: <code>{sale.student.barcode || '—'}</code></span>
        <span className="global-search-result-meta">{formatColomboDate(sale.createdAt)} · {formatOrdinaryAmount(sale.grandTotal)}</span>
      </span><IconChevronRight size={15} aria-hidden="true" className="global-search-chevron" />
    </button>;
  }

  function renderSmartRecord(record: SmartResult, index: number) {
    if ('memberPagination' in record) {
      const expanded = expandedGroups.has(record.id);
      const groupStudent = record.summary.student;
      const companyText = (student: InvestigationStudent) => student.company
        ? `${student.company.name} (${student.company.code})`
        : `${student.companyName ?? ''}${student.companyCode ? ` (${student.companyCode})` : ''}`;
      return <article key={`${record.category}-${record.id}`} id={`${listboxId}-option-${index}`} className={`global-search-investigation-group ${index === highlight ? 'is-highlighted' : ''}`} onMouseEnter={() => setHighlight(index)}>
        <div className="global-search-investigation-heading">
          <div>
            <strong>{record.category === 'duplicateBarcode' ? `Barcode ${record.summary.barcode}` : record.category === 'multipleCompletedSales' ? groupStudent?.fullName : record.title}</strong>
            <span>{record.category === 'duplicateBarcode'
              ? `${record.summary.recordCount} student records · ${record.summary.companyCount} companies`
              : record.category === 'multipleCompletedSales' ? `${record.summary.completedSaleCount} completed sales · manual review` : record.title}</span>
            {groupStudent && <span>{companyText(groupStudent)} · Student <code>{groupStudent.studentNumber}</code> · Barcode <code>{groupStudent.barcode || '—'}</code>{groupStudent.isActive === false ? ' · Inactive' : ''}</span>}
            {record.category === 'duplicateBarcode' && <span>Matching values can be legitimate; review each student record separately.</span>}
          </div>
          <button type="button" className="global-search-investigation-toggle" aria-expanded={expanded} aria-controls={`${listboxId}-group-${index}`}
            onClick={() => setExpandedGroups((current) => { const next = new Set(current); expanded ? next.delete(record.id) : next.add(record.id); return next; })}>
            {expanded ? 'Hide records' : `Review ${record.members.length}${record.memberPagination.hasMore ? '+' : ''}`}
          </button>
        </div>
        {expanded && <div id={`${listboxId}-group-${index}`} className="global-search-investigation-members">
          {record.category === 'multipleCompletedSales' ? record.members.map((member) => {
            const sale = member as InvestigationSale;
            return <button key={sale.id} type="button" className="global-search-investigation-member" onClick={() => setSelectedSmartRecord({ type: 'sale', id: sale.id })}>
              <span><strong>{sale.saleNumber}</strong><small>{sale.createdBy.displayName} · {formatColomboDate(sale.createdAt)}</small></span><b>{formatExactLkr(sale.grandTotal)}</b>
            </button>;
          }) : record.members.map((member) => {
            const student = member as InvestigationStudent;
            return <button key={student.id} type="button" className="global-search-investigation-member" onClick={() => setSelectedSmartRecord({ type: 'student', id: student.id })}>
              <span><strong>{student.fullName}</strong><small>{companyText(student)} · Student <code>{student.studentNumber}</code> · Barcode <code>{student.barcode || 'Missing'}</code></small>
                {record.category === 'missingSale' && student.saleState && <small>{student.saleState === 'noSales' ? 'No sales' : student.saleState === 'draftOnly' ? 'Draft sales only' : student.saleState === 'voidedOnly' ? 'Voided sales only' : student.saleState === 'draftAndVoided' ? 'Draft and voided sales' : 'Sales without a completed sale'}</small>}</span>
              <IconChevronRight size={15} aria-hidden="true" />
            </button>;
          })}
          {record.memberPagination.hasMore && <button type="button" className="global-search-investigation-more" disabled={loadingMore} onClick={() => void loadMoreGroup(record)}>{loadingMore ? 'Loading…' : 'Load more group records'}</button>}
        </div>}
      </article>;
    }
    const summary = record.type === 'sale'
      ? <>
          <span className="global-search-result-heading"><strong>{record.saleNumber}</strong><span className={`search-status search-status-${record.status}`}>{record.status}</span><b>{formatExactLkr(record.amounts.grandTotal)}</b></span>
          <span className="global-search-result-meta">{record.student.fullName} · Student <code>{record.student.studentNumber}</code> · Barcode <code>{record.student.barcode || '—'}</code></span>
          <span className="global-search-result-meta">{record.company.name} ({record.company.code}) · {record.createdBy.displayName} · {formatColomboDate(record.createdAt)}</span>
        </>
      : <>
          <span className="global-search-result-heading"><strong>{record.student.fullName}</strong><span className="search-status search-status-student">Student</span></span>
          <span className="global-search-result-meta">Student <code>{record.student.studentNumber}</code> · Barcode <code>{record.student.barcode || '—'}</code></span>
          <span className="global-search-result-meta">{record.company.name} ({record.company.code})</span>
        </>;
    return <button key={`${record.type}-${record.id}`} id={`${listboxId}-option-${index}`} role="option" aria-selected={index === highlight}
      type="button" className={`global-search-result is-summary ${index === highlight ? 'is-highlighted' : ''}`} onMouseEnter={() => setHighlight(index)}
      onClick={() => { selectedSmartResultId.current = `${listboxId}-option-${index}`; setSelectedSmartRecord({ type: record.type, id: record.id }); setSearchError(''); setOpen(true); }}>
      <span className="global-search-result-icon" aria-hidden="true">{record.type === 'sale' ? <IconReceipt size={16} /> : <IconSearch size={16} />}</span><span className="global-search-result-copy">{summary}</span><IconChevronRight size={15} aria-hidden="true" className="global-search-chevron" />
    </button>;
  }

  const shortcut = isMac ? '⌘ K' : 'Ctrl K';

  return (
    <div ref={wrapperRef} className="global-search-shell">
      <label htmlFor={inputId} className="sr-only">{isSuperadmin ? 'Search records or commands' : 'Search by student number or barcode'}</label>
      <div className={`global-search-control ${open ? 'is-open' : ''}`}>
        <IconSearch size={17} aria-hidden="true" className="global-search-icon" />
        <input id={inputId} ref={inputRef} type="search" role="combobox" aria-label={isSuperadmin ? 'Search records or commands' : 'Student number or barcode'}
          aria-autocomplete="list" aria-expanded={showPanel} aria-controls={panelId}
          aria-activedescendant={showPanel && currentSuggestions.length > 0
            ? `${listboxId}-suggestion-${highlight}`
            : showPanel && (ordinaryHits.length || (smartResults?.category === 'sales' || smartResults?.category === 'students') && smartResults.records.length)
              ? `${listboxId}-option-${highlight}`
              : undefined}
          autoComplete="off" value={query} placeholder={isSuperadmin ? 'Search records or commands...' : isViewer ? 'Search barcode or student number...' : 'Student number or barcode...'}
          onChange={(event) => { queryRef.current = event.target.value; setQuery(event.target.value); setOpen(true); setSuggestionEnabled(isSuperadmin); setHighlight(0); setSearchError(''); }}
          onFocus={() => { setOpen(true); setSuggestionEnabled(true); }} onKeyDown={handleKeyDown}
          onCompositionStart={() => { composingRef.current = true; }} onCompositionEnd={() => { composingRef.current = false; }} />
        {loading && <span className="global-search-spinner" aria-hidden="true" />}
        {query && <button type="button" className="global-search-clear" aria-label="Clear search" onClick={() => { queryRef.current = ''; setQuery(''); setSearchError(''); setOpen(true); setSuggestionEnabled(true); inputRef.current?.focus(); }}><IconX size={15} /></button>}
        {!query && !loading && <kbd className="global-search-shortcut" aria-hidden="true">{shortcut}</kbd>}
        {open && <button type="button" className="global-search-close" aria-label="Close search panel" onClick={() => { setOpen(false); setSuggestionEnabled(false); inputRef.current?.focus(); }}><IconX size={15} /></button>}
      </div>

      {showPanel && <section id={panelId} role="dialog" aria-labelledby={`${panelId}-title`} className="global-search-panel">
        <div className="global-search-panel-header">
          <span id={`${panelId}-title`} className="global-search-panel-title">{searchMode === 'smart' ? 'Smart Search' : 'Search'}</span>
          <span className={`global-search-mode ${searchMode === 'smart' || (isSuperadmin && suggestionEnabled) ? 'is-smart' : ''}`}>
            {isSuperadmin && (searchMode === 'smart' || suggestionEnabled)
              ? searchMode === 'smart' ? 'Superadmin · command search' : 'Smart Search defaults to all companies'
              : active?.code ?? 'Active company'}
          </span>
        </div>

        {selectedSmartRecord && isSuperadmin ? <>
          {isSuperadmin && searchMode === 'smart' && <div className="global-search-scope" aria-live="polite">Scope: {smartScope}</div>}
          <SmartSearchDetail selection={selectedSmartRecord} role={user?.role ?? ''} onBack={() => {
            const resultId = selectedSmartResultId.current ?? `${listboxId}-option-${highlight}`;
            setSelectedSmartRecord(null);
            window.requestAnimationFrame(() => { document.getElementById(resultId)?.focus() ?? inputRef.current?.focus(); selectedSmartResultId.current = null; });
          }} />
        </> : <>
        {isSuperadmin && searchMode === 'smart' && <div className="global-search-scope" aria-live="polite">Scope: {smartScope}</div>}

        {isSuperadmin && searchMode === 'smart' && visibleSmartTokens.length > 0 && <div className="global-search-chips" aria-label="Parsed command filters">
          {visibleSmartTokens.map((token, index) => <span className="global-search-chip" key={`${token.key}-${index}`}>
            <span>{chipText(token.key, token.value)}</span>
            <button type="button" aria-label={`Remove ${token.key} filter`} onClick={() => { const next = removeUiCommand(query, index); queryRef.current = next; setQuery(next); setHighlight(0); }}><IconX size={12} /></button>
          </span>)}
        </div>}

        {showInitialCommands && <div className="global-search-section-heading">Suggested commands</div>}
        {currentSuggestions.length > 0 && <div id={`${listboxId}-suggestions`} role="listbox" aria-label="Search suggestions" className="global-search-list">
          {currentSuggestions.map((suggestion, index) => <button key={`${suggestion.kind}-${suggestion.value}`} id={`${listboxId}-suggestion-${index}`} role="option" aria-selected={index === highlight}
            type="button" className={`global-search-suggestion ${index === highlight ? 'is-highlighted' : ''}`} onMouseEnter={() => setHighlight(index)} onClick={() => chooseSuggestion(suggestion)}>
              <span className={`global-search-suggestion-command ${suggestion.kind === 'investigation' ? 'is-investigation' : ''}`}>{suggestion.kind === 'investigation' ? 'Investigation · ' : ''}{suggestion.label}</span><span className="global-search-suggestion-copy"><span>{suggestion.description}</span></span>
          </button>)}
        </div>}

        {isSuperadmin && searchMode === 'smart' && <div className="global-search-smart-actions">
          <button type="button" className="global-search-submit" disabled={loading || !query.trim()} onClick={() => void submitSmartSearch()}>{loading ? 'Searching…' : 'Search records'} <kbd>Enter</kbd></button>
        </div>}

        <div role="status" aria-live="polite" className="global-search-live">
          {loading && 'Searching…'}
          {!loading && searchError && <span className="global-search-error">{searchError}</span>}
          {!loading && !searchError && searchMode === 'smart' && smartTokens.error && <span className="global-search-error">{smartTokens.error}</span>}
        </div>

        {!loading && !searchError && searchMode === 'smart' && smartResults && <>
          <div className="global-search-section-heading" aria-live="polite">{smartResults.category === 'sales' ? 'Sales' : smartResults.category === 'students' ? 'Students' : smartResults.records[0] && 'title' in smartResults.records[0] ? smartResults.records[0].title : 'Investigation results'} · {smartResults.records.length} loaded</div>
          {smartResults.records.length === 0 ? <div className="global-search-empty">No matching records found.</div>
            : <div id={listboxId} role={smartResults.category === 'sales' || smartResults.category === 'students' ? 'listbox' : undefined} aria-label={`${smartResults.category} search results`} className="global-search-list global-search-results-list">
              {smartResults.records.map(renderSmartRecord)}
            </div>}
          {smartResults.pagination.hasMore && <div className="global-search-load-more"><span>{smartResults.records.length} loaded; more results are available.</span><button type="button" disabled={loadingMore} onClick={() => void loadMoreSmart()}>{loadingMore ? 'Loading…' : 'Load more'}</button></div>}
        </>}

        {!loading && !searchError && searchMode !== 'smart' && query.trim() && ordinaryResults && <>
          <div className="global-search-section-heading">Search results</div>
          {ordinaryHits.length === 0 ? <div className="global-search-empty">No invoices found for “{query.trim()}”.</div>
            : <div id={listboxId} role="listbox" aria-label="Search results" className="global-search-list global-search-results-list">{ordinaryHits.map(renderOrdinarySale)}</div>}
          {isViewer && ordinaryResults.hasMore && <div className="global-search-load-more"><span>{ordinaryHits.length} loaded; more results are available.</span><button type="button" disabled={loadingMore} onClick={() => void loadMoreOrdinary()}>{loadingMore ? 'Loading…' : 'Show more invoices'}</button></div>}
          {isViewer && ordinaryResults.truncated && <div className="global-search-empty">Result limit reached. Refine the identifier.</div>}
        </>}

        {!query.trim() && !isSuperadmin && <div className="global-search-empty">Search by student number or barcode in the active company.</div>}
        <footer className="global-search-footer"><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> {searchMode === 'smart' ? 'Search' : 'Open'}</span><span><kbd>Esc</kbd> Close</span></footer>
        </>}
      </section>}
    </div>
  );

  async function loadMoreOrdinary() {
    if (!isViewer || !active?.id || !ordinaryResults?.hasMore || loadingMore) return;
    const companyId = active.id;
    const value = query.trim();
    const requestId = ordinaryRequestId.current;
    const controller = new AbortController();
    paginationController.current?.abort();
    paginationController.current = controller;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ q: value, companyId, limit: '10', offset: String(ordinaryHits.length) });
      const data = await api.get<OrdinaryResults>(`/search?${params.toString()}`, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== ordinaryRequestId.current || active?.id !== companyId) return;
      setOrdinaryResults((current) => current && current.sales.length === ordinaryHits.length ? { ...data, sales: [...current.sales, ...data.sales] } : current);
    } catch {
      if (!controller.signal.aborted && requestId === ordinaryRequestId.current) setSearchError('Search unavailable. Check your connection and try again.');
    } finally {
      if (paginationController.current === controller) paginationController.current = null;
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }
}

