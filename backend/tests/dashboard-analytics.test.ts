import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DashboardPeriodSchema, observedDashboardEnd, resolveDashboardPeriod } from '../src/modules/dashboard/dashboard-period.js';

test('Last 3 Months defaults and spans the current plus previous two Colombo calendar months', () => {
  assert.equal(DashboardPeriodSchema.parse({}).range, 'last_3_months');

  const december = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'last_3_months' }), new Date('2026-11-30T18:30:00.000Z'));
  assert.equal(december.label, 'Last 3 Months');
  assert.equal(december.from, '2026-10-01');
  assert.equal(december.to, '2026-12-31');
  assert.equal(december.startInclusive.toISOString(), '2026-09-30T18:30:00.000Z');
  assert.equal(december.endExclusive.toISOString(), '2026-12-31T18:30:00.000Z');

  const january = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'last_3_months' }), new Date('2027-01-15T00:00:00.000Z'));
  assert.equal(january.from, '2026-11-01');
  assert.equal(january.to, '2027-01-31');

  const february = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'last_3_months' }), new Date('2027-02-10T00:00:00.000Z'));
  assert.equal(february.from, '2026-12-01');
  assert.equal(february.to, '2027-02-28');
  const leapFebruary = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'last_3_months' }), new Date('2028-02-10T00:00:00.000Z'));
  assert.equal(leapFebruary.to, '2028-02-29');
});

test('future dates are not included as completed activity or chart zeroes', () => {
  const period = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'last_3_months' }), new Date('2026-11-30T18:30:00.000Z'));
  const observed = observedDashboardEnd(period, new Date('2026-11-30T18:30:00.000Z'));
  assert.equal(period.to, '2026-12-31');
  assert.equal(observed.to, '2026-12-01');
  assert.equal(observed.endExclusive.toISOString(), '2026-12-01T18:30:00.000Z');

  const futureCustom = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'custom', from: '2026-12-10', to: '2026-12-20' }), new Date('2026-11-30T18:30:00.000Z'));
  const clipped = observedDashboardEnd(futureCustom, new Date('2026-11-30T18:30:00.000Z'));
  assert.equal(clipped.to, '2026-12-01');
});

test('Today uses Asia/Colombo calendar boundaries, including UTC date rollover', () => {
  const query = DashboardPeriodSchema.parse({ range: 'today' });
  const period = resolveDashboardPeriod(query, new Date('2026-11-22T19:00:00.000Z'));
  assert.equal(period.from, '2026-11-23');
  assert.equal(period.to, '2026-11-23');
  assert.equal(period.startInclusive.toISOString(), '2026-11-22T18:30:00.000Z');
  assert.equal(period.endExclusive.toISOString(), '2026-11-23T18:30:00.000Z');
});

test('This Week starts Monday and ends before the following Monday in Colombo time', () => {
  const period = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'this_week' }), new Date('2026-11-22T12:00:00.000Z'));
  assert.equal(period.from, '2026-11-16');
  assert.equal(period.to, '2026-11-22');
  assert.equal(period.startInclusive.toISOString(), '2026-11-15T18:30:00.000Z');
  assert.equal(period.endExclusive.toISOString(), '2026-11-22T18:30:00.000Z');
});

test('This Month handles month-end boundaries and custom periods are bounded and validated', () => {
  const month = resolveDashboardPeriod(DashboardPeriodSchema.parse({ range: 'this_month' }), new Date('2026-11-30T17:00:00.000Z'));
  assert.equal(month.from, '2026-11-01');
  assert.equal(month.to, '2026-11-30');
  assert.equal(month.startInclusive.toISOString(), '2026-10-31T18:30:00.000Z');
  assert.equal(month.endExclusive.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(DashboardPeriodSchema.safeParse({ range: 'custom', from: '2026-12-02', to: '2026-12-01' }).success, false);
  assert.equal(DashboardPeriodSchema.safeParse({ range: 'custom', from: '2025-01-01', to: '2026-01-02' }).success, false);
  assert.equal(DashboardPeriodSchema.safeParse({ range: 'custom', from: '2026-12-01', to: '2026-12-02' }).success, true);
});

test('dashboard contracts separate operational and financial access at the backend', async () => {
  const routes = await readFile(new URL('../src/modules/dashboard/routes.ts', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/modules/dashboard/analytics.ts', import.meta.url), 'utf8');
  const salePersistence = await readFile(new URL('../src/modules/sales/sale-edit-persistence.ts', import.meta.url), 'utf8');
  assert.match(routes, /router\.use\(authenticate\)/);
  assert.match(routes, /'\/operational',[\s\S]*?permittedCompanyIds\(req\.user!\.id, req\.user!\.role\)/);
  assert.match(routes, /'\/command-center',[\s\S]*?authorizeRole\('superadmin'\)/);
  assert.doesNotMatch(routes, /companyId:\s*z\./);
  assert.match(routes, /CommandCenterQuerySchema[\s\S]*?\.strict\(\)/);

  const operational = service.slice(service.indexOf("kind: 'operational'"), service.indexOf('export async function getSuperadminDashboard'));
  assert.doesNotMatch(operational, /grandTotal|revenue|unitPrice|unitCost/);
  assert.match(service, /s\.created_by = \$\{user\.id\}::uuid/);
  assert.match(service, /hasCompanyPermission\([\s\S]*permission: 'students:view'/);
  assert.match(service, /COUNT\(DISTINCT s\.student_id\)/);
  assert.match(service, /status = 'completed'/);
  assert.match(service, /s\.completed_at/);
  assert.match(service, /s\.voided_at/);
  assert.match(service, /'Unknown \/ Legacy'/);
  assert.doesNotMatch(service, /s\.created_at/);
  assert.match(service, /observedDashboardEnd\(period, now\)/);
  assert.match(service, /registeredStudents: students/);
  assert.match(service, /companies,/);
  assert.match(service, /inventoryAttention,/);
  assert.match(salePersistence, /data: input\.sale/);
  assert.doesNotMatch(salePersistence.slice(salePersistence.indexOf('await tx.sale.update'), salePersistence.indexOf('await tx.saleItem.createMany')), /createdBy|completedAt/);
});

test('company and user performance result sets are paginated instead of silently truncated', async () => {
  const routes = await readFile(new URL('../src/modules/dashboard/routes.ts', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/modules/dashboard/analytics.ts', import.meta.url), 'utf8');
  assert.match(routes, /sellerOffset: z\.coerce\.number\(\)[\s\S]*companyOffset: z\.coerce\.number\(\)/);
  assert.match(service, /LIMIT \$\{MAX_PERFORMANCE_SELLERS \+ 1\} OFFSET \$\{sellerOffset\}/);
  assert.match(service, /LIMIT \$\{MAX_PERFORMANCE_COMPANIES \+ 1\} OFFSET \$\{companyOffset\}/);
  assert.match(service, /userPerformanceHasMore/);
  assert.match(service, /companyPerformanceHasMore/);
});

test('dashboard retains no legacy summary route that exposes financial fields', async () => {
  const routes = await readFile(new URL('../src/modules/dashboard/routes.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(routes, /router\.get\(\s*'\/summary'/);
  assert.doesNotMatch(routes, /grandTotal|salesLast30d/);
});
