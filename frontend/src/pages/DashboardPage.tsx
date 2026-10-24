import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { useAuth } from '../lib/auth';
import { companyColor, initials } from '../lib/companyColor';

import StatCard from '../components/ui/StatCard';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';

import {
  IconUsers,
  IconReceipt,
  IconWarning,
  IconPlus,
  IconBook,
  IconChevronRight,
  IconBuilding,
} from '../components/icons';

interface Summary {
  students: number;
  salesLast30d: { count: number; total: number };
  lowStockAlerts: number;
  recentSales: {
    id: string;
    saleNumber: string;
    grandTotal: string;
    createdAt: string;
    student: { fullName: string; studentNumber: string };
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
    <div className="min-w-0 space-y-5">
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

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {summaryLoading ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : summaryError ? (
          <div className="card p-5 sm:col-span-2 xl:col-span-3">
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
            <StatCard
              label="Students"
              value={summary?.students ?? '—'}
              hint="Registered"
              icon={<IconUsers size={18} />}
              tone="brand"
            />
            <StatCard
              label="Sales · 30d"
              value={summary?.salesLast30d.count ?? '—'}
              hint={formatCurrency(summary?.salesLast30d.total ?? 0)}
              icon={<IconReceipt size={18} />}
              tone="emerald"
            />
            <StatCard
              label="Low stock"
              value={summary?.lowStockAlerts ?? '—'}
              hint={
                summary && summary.lowStockAlerts > 0
                  ? 'Needs attention'
                  : 'All clear'
              }
              icon={<IconWarning size={18} />}
              tone={summary && summary.lowStockAlerts > 0 ? 'red' : 'amber'}
            />
          </>
        )}
      </div>

      {/* Recent sales */}
      <div className="card min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recent sales</h2>
            <p className="mt-0.5 text-xs text-slate-500">{active.name}</p>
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
          <div className="space-y-4 p-5">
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
          <div className="px-5 py-8">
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
          <div className="overflow-x-auto">
            <table className="table-base w-full">
              <thead>
                <tr>
                  <th>Bill</th>
                  <th>Student</th>
                  <th className="table-num">Total</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {summary.recentSales.map((sale) => (
                  <tr key={sale.id}>
                    <td className="whitespace-nowrap">
                      <Link
                        to={`/sales/${sale.id}`}
                        className="font-mono text-xs font-medium text-brand-600 hover:text-brand-700"
                      >
                        {sale.saleNumber}
                      </Link>
                    </td>
                    <td>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                          {initials(sale.student.fullName)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm text-slate-800">
                            {sale.student.fullName}
                          </p>
                          <p className="truncate font-mono text-xs text-slate-500">
                            {sale.student.studentNumber}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="table-num whitespace-nowrap font-medium tabular-nums">
                      {formatCurrency(sale.grandTotal)}
                    </td>
                    <td className="whitespace-nowrap text-xs text-slate-500">
                      {formatDate(sale.createdAt)}
                    </td>
                    <td className="text-right">
                      <Link
                        to={`/sales/${sale.id}`}
                        className="text-xs font-medium text-slate-500 hover:text-brand-700"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
