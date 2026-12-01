import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { checkGlobalPermission } from '../../middleware/authorize.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { observedDashboardEnd, resolveDashboardPeriod, type DashboardPeriodQuery } from './dashboard-period.js';

type CountRow = { count: number; students: number };
type HourRow = { hour: number; salesCount: number };
type DateRow = { date: string; salesCount: number; revenue?: number };
type UserRow = { userId: string | null; displayName: string | null; salesCount: number; revenue: number };
type CompanyRow = { companyId: string; companyName: string; salesCount: number; revenue: number };

const MAX_PERFORMANCE_SELLERS = 100;
const MAX_PERFORMANCE_COMPANIES = 500;

function calendarDays(from: string, to: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function completeDailySeries(rows: DateRow[], from: string, to: string): DateRow[] {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return calendarDays(from, to).map((date) => byDate.get(date) ?? { date, salesCount: 0, revenue: 0 });
}

function completeWeeklySeries(rows: DateRow[], from: string, to: string): DateRow[] {
  const fromDate = new Date(`${from}T00:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - ((fromDate.getUTCDay() + 6) % 7));
  const toDate = new Date(`${to}T00:00:00Z`);
  toDate.setUTCDate(toDate.getUTCDate() - ((toDate.getUTCDay() + 6) % 7));
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const result: DateRow[] = [];
  while (fromDate <= toDate) {
    const date = fromDate.toISOString().slice(0, 10);
    result.push(byDate.get(date) ?? { date, salesCount: 0, revenue: 0 });
    fromDate.setUTCDate(fromDate.getUTCDate() + 7);
  }
  return result;
}

function companyFilter(companyIds: string[], alias = 's'): Prisma.Sql {
  if (!companyIds.length) return Prisma.sql`AND FALSE`;
  return Prisma.sql`AND ${Prisma.raw(alias)}.company_id IN (${Prisma.join(companyIds.map((id) => Prisma.sql`${id}::uuid`))})`;
}

export async function permittedCompanyIds(userId: string, role: string): Promise<string[]> {
  const memberships = await prisma.userCompany.findMany({
    where: { userId, company: { isActive: true } },
    select: { companyId: true },
  });
  const decisions = await Promise.all(memberships.map(({ companyId }) => hasCompanyPermission({
    userId, role, companyId, permission: 'students:view',
  })));
  return memberships.flatMap(({ companyId }, index) => decisions[index] ? [companyId] : []);
}

function dateFilter(start: Date, end: Date, column = 's.completed_at'): Prisma.Sql {
  return Prisma.sql`AND ${Prisma.raw(column)} >= ${start} AND ${Prisma.raw(column)} < ${end}`;
}

export async function getOperationalDashboard(
  user: { id: string; role: string },
  companyIds: string[],
  query: DashboardPeriodQuery,
  now = new Date(),
) {
  const period = resolveDashboardPeriod(query, now);
  const observed = observedDashboardEnd(period, now);
  const scoped = companyFilter(companyIds);
  const currentDay = resolveDashboardPeriod({ range: 'today' }, now);
  const currentWeek = resolveDashboardPeriod({ range: 'this_week' }, now);
  const observedDay = observedDashboardEnd(currentDay, now);
  const observedWeek = observedDashboardEnd(currentWeek, now);
  const [companyAggregate, personalPeriod, today, week, hourly, weekly, firstLast, recent, canViewInventory] = await Promise.all([
    prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS count, COUNT(DISTINCT s.student_id)::int AS students
      FROM sales s WHERE s.status = 'completed'
        ${dateFilter(period.startInclusive, observed.endExclusive)} ${scoped}
    `),
    prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS count, COUNT(DISTINCT s.student_id)::int AS students
      FROM sales s WHERE s.status = 'completed' AND s.created_by = ${user.id}::uuid
        ${dateFilter(period.startInclusive, observed.endExclusive)} ${scoped}
    `),
    prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(*)::int AS count FROM sales s WHERE s.status = 'completed'
        AND s.created_by = ${user.id}::uuid ${dateFilter(currentDay.startInclusive, observedDay.endExclusive)} ${scoped}
    `),
    prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(*)::int AS count FROM sales s WHERE s.status = 'completed'
        AND s.created_by = ${user.id}::uuid ${dateFilter(currentWeek.startInclusive, observedWeek.endExclusive)} ${scoped}
    `),
    prisma.$queryRaw<HourRow[]>(Prisma.sql`
      SELECT EXTRACT(HOUR FROM s.completed_at AT TIME ZONE 'Asia/Colombo')::int AS hour,
        COUNT(*)::int AS "salesCount"
      FROM sales s WHERE s.status = 'completed' AND s.created_by = ${user.id}::uuid
        ${dateFilter(period.startInclusive, observed.endExclusive)} ${scoped}
      GROUP BY 1 ORDER BY 1
    `),
    prisma.$queryRaw<DateRow[]>(Prisma.sql`
      SELECT TO_CHAR((s.completed_at AT TIME ZONE 'Asia/Colombo')::date, 'YYYY-MM-DD') AS date,
        COUNT(*)::int AS "salesCount"
      FROM sales s WHERE s.status = 'completed' AND s.created_by = ${user.id}::uuid
        ${dateFilter(currentWeek.startInclusive, observedWeek.endExclusive)} ${scoped}
      GROUP BY 1 ORDER BY 1
    `),
    prisma.$queryRaw<Array<{ first: Date | null; last: Date | null; hours: number }>>(Prisma.sql`
      SELECT MIN(s.completed_at) AS first, MAX(s.completed_at) AS last,
        COUNT(DISTINCT DATE_TRUNC('hour', s.completed_at AT TIME ZONE 'Asia/Colombo'))::int AS hours
      FROM sales s WHERE s.status = 'completed' AND s.created_by = ${user.id}::uuid
        ${dateFilter(period.startInclusive, observed.endExclusive)} ${scoped}
    `),
    prisma.sale.findMany({
      where: { status: 'completed', completedAt: { gte: period.startInclusive, lt: observed.endExclusive }, companyId: { in: companyIds } },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      take: 8,
      select: {
        id: true, saleNumber: true, completedAt: true,
        student: { select: { studentNumber: true } },
        company: { select: { name: true } },
      },
    }),
    checkGlobalPermission(user.id, user.role, 'items:view').then(({ allowed }) => allowed),
  ]);

  const inventoryAttention = canViewInventory
    ? await prisma.stockAlert.count({ where: { resolvedAt: null, isRead: false } })
    : null;

  return {
    kind: 'operational' as const,
    period,
    personal: {
      completedSalesToday: today[0]?.count ?? 0,
      completedSalesThisWeek: week[0]?.count ?? 0,
      completedSalesInPeriod: personalPeriod[0]?.count ?? 0,
      uniqueStudentsServedInPeriod: personalPeriod[0]?.students ?? 0,
      hourlyActivity: Array.from({ length: 24 }, (_, hour) => ({ hour, salesCount: hourly.find((row) => row.hour === hour)?.salesCount ?? 0 })),
      mondayToSunday: completeDailySeries(weekly, currentWeek.from, observedWeek.to),
      firstSaleAt: firstLast[0]?.first?.toISOString() ?? null,
      lastSaleAt: firstLast[0]?.last?.toISOString() ?? null,
      distinctSalesHours: firstLast[0]?.hours ?? 0,
    },
    companyTotals: {
      completedSales: companyAggregate[0]?.count ?? 0,
      uniqueStudentsServed: companyAggregate[0]?.students ?? 0,
    },
    recentSales: recent.map((sale) => ({
      id: sale.id,
      saleNumber: sale.saleNumber,
      completedAt: sale.completedAt?.toISOString() ?? null,
      studentNumber: sale.student.studentNumber,
      companyName: sale.company.name,
    })),
    inventoryAttention,
  };
}

export async function getSuperadminDashboard(
  query: DashboardPeriodQuery,
  dailyUserId: string | undefined,
  sellerOffset = 0,
  companyOffset = 0,
  now = new Date(),
) {
  const period = resolveDashboardPeriod(query, now);
  const observed = observedDashboardEnd(period, now);
  const periodFilterSql = dateFilter(period.startInclusive, observed.endExclusive);
  const voidDateFilter = dateFilter(period.startInclusive, observed.endExclusive, 's.voided_at');
  const [sales, voids, students, served, sellers, companies, hourly, daily, weekly, byUser, byCompany, dailyUserActivity, inventoryAttention] = await Promise.all([
    prisma.$queryRaw<Array<{ count: number; revenue: number }>>(Prisma.sql`
      SELECT COUNT(*)::int AS count, COALESCE(SUM(s.grand_total), 0)::float8 AS revenue
      FROM sales s WHERE s.status = 'completed' ${periodFilterSql}
    `),
    prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(*)::int AS count FROM sales s WHERE s.status = 'void' ${voidDateFilter}
    `),
    prisma.student.count(),
    prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT s.student_id)::int AS count FROM sales s
      WHERE s.status = 'completed' ${periodFilterSql}
    `),
    prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT s.created_by)::int AS count FROM sales s
      WHERE s.status = 'completed' ${periodFilterSql}
    `),
    prisma.company.count({ where: { isActive: true } }),
    prisma.$queryRaw<HourRow[]>(Prisma.sql`
      SELECT EXTRACT(HOUR FROM s.completed_at AT TIME ZONE 'Asia/Colombo')::int AS hour, COUNT(*)::int AS "salesCount"
      FROM sales s WHERE s.status = 'completed' ${periodFilterSql}
      GROUP BY 1 ORDER BY 1
    `),
    prisma.$queryRaw<DateRow[]>(Prisma.sql`
      SELECT TO_CHAR((s.completed_at AT TIME ZONE 'Asia/Colombo')::date, 'YYYY-MM-DD') AS date,
        COUNT(*)::int AS "salesCount", COALESCE(SUM(s.grand_total), 0)::float8 AS revenue
      FROM sales s WHERE s.status = 'completed' ${periodFilterSql}
      GROUP BY 1 ORDER BY 1
    `),
    prisma.$queryRaw<DateRow[]>(Prisma.sql`
      SELECT TO_CHAR(DATE_TRUNC('week', s.completed_at AT TIME ZONE 'Asia/Colombo')::date, 'YYYY-MM-DD') AS date,
        COUNT(*)::int AS "salesCount", COALESCE(SUM(s.grand_total), 0)::float8 AS revenue
      FROM sales s WHERE s.status = 'completed' ${periodFilterSql}
      GROUP BY 1 ORDER BY 1
    `),
    prisma.$queryRaw<UserRow[]>(Prisma.sql`
      SELECT s.created_by::text AS "userId", COALESCE(u.display_name, 'Unknown / Legacy') AS "displayName",
        COUNT(*)::int AS "salesCount", COALESCE(SUM(s.grand_total), 0)::float8 AS revenue
      FROM sales s LEFT JOIN users u ON u.id = s.created_by
      WHERE s.status = 'completed' ${periodFilterSql}
      GROUP BY s.created_by, u.display_name
      ORDER BY COUNT(*) DESC, COALESCE(u.display_name, 'Unknown / Legacy') COLLATE "C" ASC
      LIMIT ${MAX_PERFORMANCE_SELLERS + 1} OFFSET ${sellerOffset}
    `),
    prisma.$queryRaw<CompanyRow[]>(Prisma.sql`
      SELECT c.id::text AS "companyId", c.name AS "companyName", COUNT(s.id)::int AS "salesCount",
        COALESCE(SUM(s.grand_total), 0)::float8 AS revenue
      FROM companies c LEFT JOIN sales s ON s.company_id = c.id AND s.status = 'completed'
        AND s.completed_at >= ${period.startInclusive} AND s.completed_at < ${observed.endExclusive}
      GROUP BY c.id, c.name ORDER BY revenue DESC, c.name COLLATE "C" ASC
      LIMIT ${MAX_PERFORMANCE_COMPANIES + 1} OFFSET ${companyOffset}
    `),
    dailyUserId
      ? prisma.$queryRaw<DateRow[]>(Prisma.sql`
          SELECT TO_CHAR((s.completed_at AT TIME ZONE 'Asia/Colombo')::date, 'YYYY-MM-DD') AS date,
            COUNT(*)::int AS "salesCount"
          FROM sales s WHERE s.status = 'completed' AND s.created_by = ${dailyUserId}::uuid ${periodFilterSql}
          GROUP BY 1 ORDER BY 1
        `)
      : Promise.resolve([] as DateRow[]),
    prisma.stockAlert.count({ where: { resolvedAt: null, isRead: false } }),
  ]);

  const performanceRows = byUser.slice(0, MAX_PERFORMANCE_SELLERS).map((row) => ({
    userId: row.userId,
    displayName: row.displayName ?? 'Unknown / Legacy',
    salesCount: row.salesCount,
    revenue: row.revenue,
  }));

  return {
    kind: 'superadmin' as const,
    period,
    metrics: {
      completedSales: sales[0]?.count ?? 0,
      voidedSales: voids[0]?.count ?? 0,
      registeredStudents: students,
      uniqueStudentsServed: served[0]?.count ?? 0,
      completedRevenue: sales[0]?.revenue ?? 0,
      activeSellers: sellers[0]?.count ?? 0,
      companies,
      inventoryAttention,
    },
    hourlyActivity: Array.from({ length: 24 }, (_, hour) => ({ hour, salesCount: hourly.find((row) => row.hour === hour)?.salesCount ?? 0 })),
    dailyTrend: completeDailySeries(daily, period.from, observed.to),
    weeklyTrend: completeWeeklySeries(weekly, period.from, observed.to),
    userPerformance: performanceRows,
    userPerformanceHasMore: byUser.length > MAX_PERFORMANCE_SELLERS,
    selectedUserDailyActivity: dailyUserId
      ? completeDailySeries(dailyUserActivity, period.from, observed.to)
      : null,
    companyPerformance: byCompany.slice(0, MAX_PERFORMANCE_COMPANIES),
    companyPerformanceHasMore: byCompany.length > MAX_PERFORMANCE_COMPANIES,
  };
}
