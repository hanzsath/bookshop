
import { Fragment, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import {
  IconSearch,
  IconReceipt,
  IconChevronRight,
  IconChevronDown,
  IconX,
} from '../components/icons';

interface AuditUser {
  id: string;
  username: string;
  displayName: string;
  role: { name: string };
}

interface AuditLogRow {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
  user: AuditUser | null;
}

interface AuditResponse {
  items: AuditLogRow[];
  total: number;
  limit: number;
  offset: number;
}

const ENTITY_TABS = [
  { key: '', label: 'All activity' },
  { key: 'auth', label: 'Logins' },
  { key: 'item', label: 'Items' },
  { key: 'stock', label: 'Stock' },
  { key: 'student', label: 'Students' },
  { key: 'company', label: 'Companies' },
  { key: 'sale', label: 'Sales' },
  { key: 'employee', label: 'Employees' },
  { key: 'salary_entry', label: 'Salaries' },
  { key: 'user', label: 'Users' },
] as const;

const PAGE_SIZE = 50;

interface AuditDetails {
  [key: string]: unknown;
}

function defaultFrom(): string {
  const date = new Date();
  date.setDate(date.getDate() - 30);
  return toDateInputValue(date);
}

function defaultTo(): string {
  return toDateInputValue(new Date());
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getDetails(value: unknown): AuditDetails {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as AuditDetails;
  }

  return {};
}

function getString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function getDetail(details: AuditDetails, key: string): string | null {
  return getString(details[key]);
}

function formatTime(iso: string): string {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) return 'Invalid date';

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatAction(action: string): string {
  return action
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase()) || 'Unknown action';
}

function formatEntityType(entityType: string): string {
  const labels: Record<string, string> = {
    auth: 'Authentication',
    item: 'Item',
    stock: 'Stock',
    student: 'Student',
    company: 'Company',
    sale: 'Sale',
    employee: 'Employee',
    salary_entry: 'Salary entry',
    user: 'User',
    payment: 'Payment',
    expense: 'Expense',
    settings: 'Settings',
  };

  return labels[entityType] ?? entityType.replace(/[_-]+/g, ' ');
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
}

function summarizeTarget(row: AuditLogRow): string {
  const details = getDetails(row.details);
  const fallbackId = row.entityId?.slice(0, 8);

  switch (row.entityType) {
    case 'auth': {
      const username = getDetail(details, 'username');
      const reason = getDetail(details, 'reason');
      return username
        ? `@${username}${reason ? ` · ${reason}` : ''}`
        : 'Authentication event';
    }

    case 'item': {
      const sku = getDetail(details, 'sku');
      const name = getDetail(details, 'nameEn') ?? getDetail(details, 'name');
      if (sku && name) return `${sku} · ${name}`;
      return sku ?? name ?? fallbackId ?? 'Item';
    }

    case 'company': {
      const code = getDetail(details, 'code');
      const name = getDetail(details, 'name');
      if (code && name) return `${code} · ${name}`;
      return code ?? name ?? fallbackId ?? 'Company';
    }

    case 'student': {
      const number = getDetail(details, 'studentNumber');
      const company = getDetail(details, 'companyCode');
      if (number && company) return `#${number} · ${company}`;
      return number ? `#${number}` : fallbackId ?? 'Student';
    }

    case 'sale': {
      const saleNumber = getDetail(details, 'saleNumber');
      const total = details.grandTotal;

      if (saleNumber && typeof total === 'number' && Number.isFinite(total)) {
        return `${saleNumber} · Rs ${total.toFixed(2)}`;
      }

      return saleNumber ?? fallbackId ?? 'Sale';
    }

    case 'salary_entry': {
      const employee = getDetail(details, 'employeeName');
      const employeeId = getDetail(details, 'employeeId');
      return employee
        ? `Employee · ${employee}`
        : employeeId
          ? `Employee ${employeeId.slice(0, 8)}`
          : fallbackId ?? 'Salary entry';
    }

    case 'employee':
      return (
        getDetail(details, 'employeeNumber') ??
        getDetail(details, 'name') ??
        fallbackId ??
        'Employee'
      );

    case 'user': {
      const username = getDetail(details, 'username');
      return username ? `@${username}` : fallbackId ?? 'User';
    }

    default: {
      const quantityDelta = details.quantityDelta;
      const reason = getDetail(details, 'reason');

      if (
        typeof quantityDelta === 'number' &&
        Number.isFinite(quantityDelta)
      ) {
        const sign = quantityDelta > 0 ? '+' : '';
        return `Quantity ${sign}${quantityDelta}${reason ? ` · ${reason}` : ''}`;
      }

      return fallbackId ?? formatEntityType(row.entityType);
    }
  }
}

function getActionTone(action: string): string {
  const normalized = action.toLowerCase();

  if (
    normalized.includes('failed') ||
    normalized.includes('denied') ||
    normalized.includes('error')
  ) {
    return 'bg-red-50 text-red-700 ring-red-200';
  }

  if (
    normalized.includes('deleted') ||
    normalized.includes('voided')
  ) {
    return 'bg-rose-50 text-rose-700 ring-rose-200';
  }

  if (
    normalized.includes('login_success') ||
    normalized.includes('logged_in') ||
    normalized.includes('paid') ||
    normalized.includes('completed')
  ) {
    return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  }

  if (
    normalized.includes('created') ||
    normalized.includes('purchase')
  ) {
    return 'bg-blue-50 text-blue-700 ring-blue-200';
  }

  if (
    normalized.includes('deactivated') ||
    normalized.includes('updated') ||
    normalized.includes('adjusted') ||
    normalized.includes('reset')
  ) {
    return 'bg-amber-50 text-amber-800 ring-amber-200';
  }

  return 'bg-slate-100 text-slate-700 ring-slate-200';
}

function ActionPill({ action }: { action: string }) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${getActionTone(action)}`}
      title={action}
    >
      <span className="truncate">{formatAction(action)}</span>
    </span>
  );
}

export default function AuditPage() {
  const toast = useToast();

  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [users, setUsers] = useState<AuditUser[]>([]);
  const [userId, setUserId] = useState('');

  const [userLoadFailed, setUserLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadUsers() {
      try {
        const data = await api.get<AuditUser[]>('/audit/users');

        if (!cancelled) {
          setUsers(data);
          setUserLoadFailed(false);
        }
      } catch {
        if (!cancelled) setUserLoadFailed(true);
      }
    }

    void loadUsers();

    return () => {
      cancelled = true;
    };
  }, []);

  const invalidDateRange = Boolean(from && to && from > to);

  useEffect(() => {
    if (invalidDateRange) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const timer = setTimeout(
      async () => {
        setLoading(true);

        try {
          const params = new URLSearchParams();

          if (q.trim()) params.set('q', q.trim());
          if (entityType) params.set('entityType', entityType);
          if (userId) params.set('userId', userId);
          if (from) params.set('from', from);
          if (to) params.set('to', to);

          params.set('limit', String(PAGE_SIZE));
          params.set('offset', String(page * PAGE_SIZE));

          const response = await api.get<AuditResponse>(
            `/audit?${params.toString()}`
          );

          if (!cancelled) {
            setRows(response.items);
            setTotal(response.total);
          }
        } catch (error: unknown) {
          if (!cancelled) {
            toast.error(
              getErrorMessage(error, 'Failed to load audit log')
            );
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      },
      q.trim() ? 250 : 0
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, entityType, from, to, userId, page]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const activeFilters = useMemo(
    () =>
      Number(Boolean(q.trim())) +
      Number(Boolean(entityType)) +
      Number(Boolean(userId)) +
      Number(Boolean(from)) +
      Number(Boolean(to)),
    [q, entityType, userId, from, to]
  );

  const eventCounts = useMemo(() => {
    const uniqueUsers = new Set(
      rows.map((row) => row.userId).filter((id): id is string => Boolean(id))
    );

    const failures = rows.filter((row) =>
      /failed|denied|error/i.test(row.action)
    ).length;

    return {
      events: total,
      users: uniqueUsers.size,
      failures,
    };
  }, [rows, total]);

  function resetFilters() {
    setQ('');
    setEntityType('');
    setUserId('');
    setFrom(defaultFrom());
    setTo(defaultTo());
    setPage(0);
    setExpanded(null);
  }

  function changeEntityType(value: string) {
    setEntityType(value);
    setPage(0);
    setExpanded(null);
  }

  function goToPage(nextPage: number) {
    setPage(Math.min(Math.max(0, nextPage), totalPages - 1));
    setExpanded(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        subtitle="Review system activity, account changes, sales, stock movements and other recorded events."
      />

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Matching events"
          value={eventCounts.events.toLocaleString()}
          description="Events for the selected filters"
          icon={<IconReceipt size={19} />}
        />
        <SummaryCard
          label="Users on this page"
          value={eventCounts.users.toLocaleString()}
          description="Distinct users represented on this page"
          icon={<span className="text-base font-semibold">@</span>}
        />
        <SummaryCard
          label="Failed or denied"
          value={eventCounts.failures.toLocaleString()}
          description="Matching failures on this page"
          icon={<span className="text-sm font-bold">!</span>}
          alert={eventCounts.failures > 0}
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Activity categories
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Filter the log by the type of record involved.
            </p>
          </div>
          {entityType && (
            <button
              type="button"
              onClick={() => changeEntityType('')}
              className="text-xs font-medium text-brand-700 hover:text-brand-800"
            >
              Show all
            </button>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {ENTITY_TABS.map((tab) => {
            const selected = entityType === tab.key;

            return (
              <button
                key={tab.key || 'all'}
                type="button"
                onClick={() => changeEntityType(tab.key)}
                aria-pressed={selected}
                className={`shrink-0 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                  selected
                    ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="card card-pad space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Filter activity
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Narrow results by search, user and date.
            </p>
          </div>

          {activeFilters > 0 && (
            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
              {activeFilters} filters applied
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label className="form-label" htmlFor="audit-search">
              Search
            </label>
            <div className="relative">
              <IconSearch
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="audit-search"
                className="form-input pl-9"
                placeholder="Action, entity, user…"
                value={q}
                onChange={(event) => {
                  setQ(event.target.value);
                  setPage(0);
                  setExpanded(null);
                }}
              />
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="audit-user">
              User
            </label>
            <select
              id="audit-user"
              className="form-input"
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value);
                setPage(0);
                setExpanded(null);
              }}
            >
              <option value="">All users</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.displayName} (@{user.username})
                </option>
              ))}
            </select>
            {userLoadFailed && (
              <p className="form-hint">
                The user list could not be loaded.
              </p>
            )}
          </div>

          <div>
            <label className="form-label" htmlFor="audit-from">
              From
            </label>
            <input
              id="audit-from"
              type="date"
              className="form-input"
              value={from}
              max={to || undefined}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(0);
                setExpanded(null);
              }}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="audit-to">
              To
            </label>
            <input
              id="audit-to"
              type="date"
              className="form-input"
              value={to}
              min={from || undefined}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(0);
                setExpanded(null);
              }}
            />
          </div>
        </div>

        {invalidDateRange && (
          <p className="text-xs font-medium text-red-600">
            The start date must be on or before the end date.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            Default range: last 30 days
          </p>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={resetFilters}
          >
            <IconX size={14} />
            Reset filters
          </button>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Activity history
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Select an event to inspect its recorded details.
            </p>
          </div>
          <span className="text-xs tabular-nums text-slate-500">
            {total.toLocaleString()} result{total === 1 ? '' : 's'}
          </span>
        </div>

        {invalidDateRange ? (
          <EmptyState
            icon={<IconReceipt size={32} />}
            title="Check the date range"
            description="Choose a start date that is on or before the end date."
          />
        ) : loading ? (
          <div className="space-y-4 p-5" aria-label="Loading audit log">
            {[0, 1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="flex animate-pulse items-center gap-3"
              >
                <div className="h-9 w-9 rounded-lg bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-40 rounded bg-slate-100" />
                  <div className="h-3 w-56 max-w-full rounded bg-slate-100" />
                </div>
                <div className="hidden h-5 w-24 rounded bg-slate-100 sm:block" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<IconReceipt size={32} />}
            title="No matching activity"
            description="Try a different search, select another category, or expand the date range."
            action={
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={resetFilters}
              >
                <IconX size={14} />
                Reset filters
              </button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base min-w-[850px]">
                <thead>
                  <tr>
                    <th className="w-9" aria-label="Expand details" />
                    <th>When</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const isOpen = expanded === row.id;

                    return (
                      <Fragment key={row.id}>
                        <tr
                          className="cursor-pointer transition-colors hover:bg-slate-50"
                          onClick={() =>
                            setExpanded(isOpen ? null : row.id)
                          }
                          aria-expanded={isOpen}
                        >
                          <td>
                            <span className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-slate-100">
                              {isOpen ? (
                                <IconChevronDown size={15} />
                              ) : (
                                <IconChevronRight size={15} />
                              )}
                            </span>
                          </td>

                          <td className="whitespace-nowrap">
                            <span className="text-xs font-medium text-slate-700">
                              {formatTime(row.createdAt)}
                            </span>
                          </td>

                          <td>
                            {row.user ? (
                              <div className="flex items-center gap-2.5">
                                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-[10px] font-semibold text-slate-600">
                                  {initialsOf(row.user.displayName) || '?'}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-800">
                                    {row.user.displayName}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    @{row.user.username}
                                  </p>
                                </div>
                              </div>
                            ) : (
                              <div>
                                <p className="text-xs font-medium text-slate-500">
                                  System / unknown user
                                </p>
                                {row.userId && (
                                  <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                                    {row.userId.slice(0, 8)}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>

                          <td>
                            <ActionPill action={row.action} />
                          </td>

                          <td>
                            <div className="max-w-xs">
                              <p className="truncate text-sm text-slate-700">
                                {summarizeTarget(row)}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {formatEntityType(row.entityType)}
                              </p>
                            </div>
                          </td>
                        </tr>

                        {isOpen && (
                          <tr>
                            <td
                              colSpan={5}
                              className="bg-slate-50 px-4 py-4"
                            >
                              <div className="space-y-4">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  <DetailField label="Event ID">
                                    <span className="break-all font-mono text-[11px]">
                                      {row.id}
                                    </span>
                                  </DetailField>

                                  <DetailField label="Timestamp">
                                    {formatTime(row.createdAt)}
                                  </DetailField>

                                  <DetailField label="Entity type">
                                    {formatEntityType(row.entityType)}
                                  </DetailField>

                                  <DetailField label="Entity ID">
                                    <span className="break-all font-mono text-[11px]">
                                      {row.entityId ?? 'Not recorded'}
                                    </span>
                                  </DetailField>

                                  <DetailField label="User ID">
                                    <span className="break-all font-mono text-[11px]">
                                      {row.userId ?? 'Not recorded'}
                                    </span>
                                  </DetailField>

                                  <DetailField label="Action">
                                    {row.action}
                                  </DetailField>
                                </div>

                                <div>
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <p className="text-xs font-semibold text-slate-700">
                                      Recorded details
                                    </p>
                                    <button
                                      type="button"
                                      className="text-xs font-medium text-brand-700 hover:text-brand-800"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        void navigatorCopyFallback;
                                      }}
                                    >
                                      {/* Intentionally no clipboard action */}
                                    </button>
                                  </div>

                                  <pre className="max-h-80 overflow-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-[11px] leading-5 text-slate-700">
                                    {JSON.stringify(row.details ?? null, null, 2)}
                                  </pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Showing{' '}
                <span className="font-medium text-slate-700">
                  {page * PAGE_SIZE + 1}–{page * PAGE_SIZE + rows.length}
                </span>{' '}
                of{' '}
                <span className="font-medium text-slate-700">
                  {total.toLocaleString()}
                </span>
              </p>

              <div className="flex items-center gap-2">
                <span className="mr-1 text-xs text-slate-500">
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={page === 0 || loading}
                  onClick={() => goToPage(page - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => goToPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <p className="px-1 text-xs leading-5 text-slate-400">
        Audit records are for accountability and troubleshooting. Keep access
        restricted to authorized staff, especially when event details contain
        personal or business information.
      </p>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  description,
  icon,
  alert = false,
}: {
  label: string;
  value: string;
  description: string;
  icon: React.ReactNode;
  alert?: boolean;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {value}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            {description}
          </p>
        </div>
        <div
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
            alert
              ? 'bg-red-50 text-red-700'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}

function DetailField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <div className="break-words text-xs text-slate-700">{children}</div>
    </div>
  );
}

