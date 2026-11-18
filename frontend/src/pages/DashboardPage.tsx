import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { useAuth } from '../lib/auth';
import { companyColor } from '../lib/companyColor';

import StatCard from '../components/ui/StatCard';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import './DashboardPage.css';

import {
  IconUsers,
  IconReceipt,
  IconWarning,
  IconPlus,
  IconBook,
  IconChevronRight,
  IconBuilding,
  IconPackage,
} from '../components/icons';

interface Summary {
  students: number;
  salesLast30d: { count: number; total: number };
  lowStockAlerts: number;
  recentSales: {
    id: string;
    saleNumber: string;
    grandTotal: number;
    createdAt: string;
    student: { studentNumber: string; barcode: string | null };
  }[];
}

function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-slate-100 ${className}`}
    />
  );
}

function StatCardSkeleton() {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-10 w-10 rounded-xl" />
      </div>
      <Skeleton className="mt-4 h-7 w-20" />
      <Skeleton className="mt-2 h-3 w-28" />
    </div>
  );
}

function formatCurrency(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 'Rs 0.00';
  return `Rs ${amount.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-LK', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StudentIdentifierIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 9v6M10 9v6M13 9v6M16 9v6M18 9v6" />
    </svg>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { companies, active, setActive, loading: companiesLoading } = useCompany();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const companyId = active?.id;
    if (!companyId) {
      setSummary(null);
      setSummaryLoading(false);
      setSummaryError(false);
      return;
    }
    let cancelled = false;
    setSummary(null);
    setSummaryLoading(true);
    setSummaryError(false);

    api
      .get<Summary>(`/dashboard/summary?companyId=${encodeURIComponent(companyId)}`)
      .then((data) => !cancelled && setSummary(data))
      .catch(() => {
        if (!cancelled) {
          setSummary(null);
          setSummaryError(true);
        }
      })
      .finally(() => !cancelled && setSummaryLoading(false));

    return () => {
      cancelled = true;
    };
  }, [active?.id, refreshKey]);

  // ----- Loading -----
  if (companiesLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-7 w-48" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
        <div className="card p-5 space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ----- No active company -----
  if (!active) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={user?.displayName ? `Welcome, ${user.displayName}` : 'Welcome'}
          subtitle="Pick a company to open its dashboard."
        />

        {companies.length === 0 ? (
          <div className="card p-6">
            <EmptyState
              icon={<IconBuilding size={28} />}
              title="No companies yet"
              description="Add your first company to get started."
              action={
                <Link to="/companies" className="btn-primary btn-sm">
                  <IconPlus size={14} />
                  Add company
                </Link>
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {companies.map((company) => {
              const color = companyColor(company.code);
              return (
                <button
                  key={company.id}
                  type="button"
                  onClick={() => setActive(company.id)}
                  className="group flex items-center gap-3 rounded-card border border-slate-200/80 bg-white p-4 text-left shadow-card transition hover:border-brand-200 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg text-xs font-bold ${color.bg} ${color.text}`}
                  >
                    {company.code.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {company.name}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                      {company.code}
                    </p>
                  </div>
                  <IconChevronRight
                    size={16}
                    className="shrink-0 text-slate-300 transition group-hover:text-slate-500"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ----- Active company dashboard -----
  const color = companyColor(active.code);

  return (
    <div className="dashboard-enter min-w-0 space-y-5">
      <PageHeader
        title={
          <span className="flex min-w-0 items-center gap-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${color.dot}`} />
            <span className="truncate">{active.name}</span>
          </span>
        }
        subtitle={<span className="font-mono text-xs text-slate-500">{active.code}</span>}
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={() => navigate('/sales/new')}
          >
            <IconPlus size={15} />
            New Sale
          </button>
        }
      />

      {/* Overview */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summaryLoading ? (
          <>
            <div className="card dashboard-lead-metric p-5 sm:col-span-2">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="mt-5 h-9 w-48" />
              <Skeleton className="mt-3 h-3 w-28" />
            </div>
            <StatCardSkeleton />
          </>
        ) : summaryError ? (
          <div className="card p-5 sm:col-span-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-50 text-red-600">
                  <IconWarning size={18} />
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Couldn’t load dashboard
                  </p>
                  <p className="text-xs text-slate-500">
                    Check your connection and try again.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm self-start sm:self-auto"
                onClick={() => setRefreshKey((k) => k + 1)}
              >
                Try again
              </button>
            </div>
          </div>
        ) : (
          <>
            <section className="dashboard-lead-metric relative isolate overflow-hidden rounded-card border border-brand-200/80 bg-brand-50/80 p-5 shadow-card sm:col-span-2 sm:p-6">
              <div className="relative flex h-full flex-col justify-between gap-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-800">
                      Sales · last 30 days
                    </p>
                    <p className="mt-4 break-words text-3xl font-semibold leading-none tabular-nums text-slate-900 sm:text-4xl">
                      {formatCurrency(summary?.salesLast30d.total ?? 0)}
                    </p>
                  </div>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-brand-200/80 bg-white/80 text-brand-700 shadow-sm">
                    <IconReceipt size={20} />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-brand-200/70 pt-3">
                  <span className="text-xs text-slate-600">Completed sales</span>
                  <span className="text-sm font-semibold tabular-nums text-slate-900">
                    {(summary?.salesLast30d.count ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </section>
            <StatCard
              label="Students"
              value={(summary?.students ?? 0).toLocaleString()}
              hint="Registered"
              icon={<IconUsers size={18} />}
              tone="brand"
            />
          </>
        )}
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
      {/* Recent sales */}
      <section className="card min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recent sales</h2>
            <p className="mt-0.5 text-xs text-slate-500">Latest bills for {active.name}</p>
          </div>
          <Link
            to="/sales"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
          >
            View all
            <IconChevronRight size={13} />
          </Link>
        </div>

        {summaryLoading ? (
          <div className="space-y-4 p-5" aria-label="Loading recent sales">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : summaryError ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Sales unavailable
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Retry from the card above.
            </p>
          </div>
        ) : !summary || summary.recentSales.length === 0 ? (
          <div className="px-5">
            <EmptyState
              icon={<IconBook size={28} />}
              title="No sales yet"
              description="Completed sales will appear here."
              action={
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => navigate('/sales/new')}
                >
                  <IconPlus size={13} />
                  Create sale
                </button>
              }
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100 md:hidden">
              {summary.recentSales.map((sale) => (
                <article key={sale.id} className="space-y-3 px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={`/sales/${sale.id}`}
                      className="rounded-sm font-mono text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      {sale.saleNumber}
                    </Link>
                    <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">
                      {formatCurrency(sale.grandTotal)}
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
                      <StudentIdentifierIcon />
                    </span>
                    <dl className="grid min-w-0 flex-1 grid-cols-1 gap-x-3 gap-y-1 min-[360px]:grid-cols-2">
                      <div className="min-w-0">
                        <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Student number
                        </dt>
                        <dd className="truncate font-mono text-xs text-slate-700">
                          {sale.student.studentNumber}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Barcode number
                        </dt>
                        <dd className="truncate font-mono text-xs text-slate-700">
                          {sale.student.barcode || '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="flex items-center justify-between gap-3 pl-9">
                    <time
                      dateTime={sale.createdAt}
                      className="text-xs text-slate-500"
                    >
                      {formatDate(sale.createdAt)}
                    </time>
                    <Link
                      to={`/sales/${sale.id}`}
                      aria-label={`View bill ${sale.saleNumber}`}
                      className="rounded-sm text-xs font-semibold text-slate-600 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      View
                    </Link>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="table-base w-full">
                <thead>
                  <tr>
                    <th scope="col">Bill</th>
                    <th scope="col">Student identifiers</th>
                    <th scope="col" className="table-num">Grand total</th>
                    <th scope="col">Sale date</th>
                    <th scope="col"><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recentSales.map((sale) => (
                    <tr key={sale.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="whitespace-nowrap">
                        <Link
                          to={`/sales/${sale.id}`}
                          className="rounded-sm font-mono text-xs font-medium text-brand-600 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          {sale.saleNumber}
                        </Link>
                      </td>
                      <td>
                        <div className="flex min-w-[250px] items-center gap-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
                            <StudentIdentifierIcon />
                          </span>
                          <div className="grid min-w-0 grid-cols-2 gap-x-3">
                            <p className="truncate font-mono text-xs text-slate-700">
                              <span className="mr-1 font-sans text-[10px] uppercase tracking-wide text-slate-400">Student #</span>
                              {sale.student.studentNumber}
                            </p>
                            <p className="truncate font-mono text-xs text-slate-500">
                              <span className="mr-1 font-sans text-[10px] uppercase tracking-wide text-slate-400">Barcode</span>
                              {sale.student.barcode || '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="table-num whitespace-nowrap font-medium tabular-nums">
                        {formatCurrency(sale.grandTotal)}
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-500">
                        <time dateTime={sale.createdAt}>
                          {formatDate(sale.createdAt)}
                        </time>
                      </td>
                      <td className="text-right">
                        <Link
                          to={`/sales/${sale.id}`}
                          aria-label={`View bill ${sale.saleNumber}`}
                          className="rounded-sm text-xs font-medium text-slate-500 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <aside className="space-y-3">
        <section className="rounded-card border border-amber-200/80 bg-amber-50/70 p-5 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-amber-800/75">
                Inventory attention
              </p>
              {summaryLoading ? (
                <>
                  <Skeleton className="mt-3 h-8 w-16" />
                  <Skeleton className="mt-2 h-3 w-36" />
                </>
              ) : summaryError || !summary ? (
                <p className="mt-3 text-xs leading-5 text-amber-900/70">
                  Alert count is unavailable. Retry loading the dashboard.
                </p>
              ) : (
                <>
                  <p className="mt-3 text-3xl font-semibold leading-none tabular-nums text-amber-950">
                    {summary.lowStockAlerts.toLocaleString()}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-amber-900/70">
                    {summary.lowStockAlerts > 0
                      ? `${summary.lowStockAlerts.toLocaleString()} unread low-stock ${summary.lowStockAlerts === 1 ? 'alert needs' : 'alerts need'} review.`
                      : 'No unread low-stock alerts need review.'}
                  </p>
                </>
              )}
            </div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-200 bg-white/80 text-amber-700">
              <IconPackage size={18} />
            </span>
          </div>
          <Link
            to="/alerts"
            className="mt-5 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-white/80 px-3 text-xs font-semibold text-amber-900 transition-colors hover:border-amber-300 hover:bg-white"
          >
            Review alerts
            <IconChevronRight size={14} />
          </Link>
        </section>

        <Link
          to="/sales/new"
          className="group flex items-center justify-between gap-3 rounded-card border border-slate-200/80 bg-white p-4 shadow-card transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-soft motion-reduce:transform-none motion-reduce:transition-none"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100/80">
              <IconPlus size={18} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900">Create a sale</span>
              <span className="mt-0.5 block text-xs text-slate-500">Start a new student bill</span>
            </span>
          </span>
          <IconChevronRight size={16} className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700" />
        </Link>
      </aside>
      </div>
    </div>
  );
}
