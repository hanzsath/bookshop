import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { createAuthenticate, type AuthRequest } from '../src/middleware/authenticate.js';
import {
  createPermissionEvaluator,
  type PermissionDataSource,
} from '../src/lib/permission-evaluator.js';
import { getAllowedGlobalPermissions } from '../src/middleware/authorize.js';
import { buildItemSalesSummaryMatrix } from '../src/modules/reports/item-sales-summary-matrix.js';
import { renderItemSalesSummaryPdf } from '../src/modules/reports/item-sales-summary-pdf.js';
import type { ItemSalesSummary } from '../src/modules/reports/item-sales-summary-service.js';
import { renderStockAdditionPdf } from '../src/modules/stock/stock-addition-pdf.js';
import type { StockAdditionReportRow } from '../src/modules/stock/stock-addition-report.js';
import { buildHandOverReport, type HandOverInput } from '../src/modules/exports/hand-over-items.js';
import { writeHandOverWorkbook } from '../src/modules/exports/hand-over-items-workbook.js';

type Metrics = Record<string, number>;
type Measurement = {
  samples: number;
  warmup: number;
  minMs: number;
  medianMs: number;
  p95Ms?: number;
  maxMs: number;
};

function percentile(values: number[], fraction: number): number {
  return values[Math.min(values.length - 1, Math.ceil(values.length * fraction) - 1)];
}

async function measure(operation: () => unknown | Promise<unknown>, samples = 30, warmup = 5): Promise<Measurement> {
  for (let index = 0; index < warmup; index += 1) await operation();
  const times: number[] = [];
  for (let index = 0; index < samples; index += 1) {
    const start = performance.now();
    await operation();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    samples,
    warmup,
    minMs: times[0],
    medianMs: percentile(times, 0.5),
    ...(samples >= 20 ? { p95Ms: percentile(times, 0.95) } : {}),
    maxMs: times[times.length - 1],
  };
}

function makePermissionSource(
  companyCount: number,
  role: 'superadmin' | 'admin' | 'user' | 'viewer' = 'admin',
  options: { activeUser?: boolean; userEffect?: string | null; deniedCompanyId?: string; grantedCompanyId?: string; missingCompanyId?: string; inactiveCompanyId?: string } = {},
) {
  const stats: Metrics = {};
  let active = 0;
  let maxActive = 0;
  const track = async <T>(name: string, value: T): Promise<T> => {
    stats[name] = (stats[name] ?? 0) + 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    await Promise.resolve();
    active -= 1;
    return value;
  };
  const ids = Array.from({ length: companyCount }, (_, index) =>
    `${String(index + 1).padStart(8, '0')}-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  );
  const definitions = new Map<string, { id: string; key: string; scope: string; isProtected: boolean; isActive: boolean }>();
  const companyKeys = new Set(['students:view', 'students:edit', 'sales:create', 'sales:edit', 'sales:void']);
  const keys = [
    'users:manage', 'audit:view', 'sales:edit', 'sales:void', 'stock:adjust', 'sales:create',
    'items:view', 'items:edit', 'salaries:enter', 'reports:view', 'finance:view',
    'exports:create', 'students:view', 'students:edit', 'companies:edit', 'settings:edit',
    'other-invoices:view', 'other-invoices:create', 'other-invoices:void', 'other-invoices:settings',
  ];
  keys.forEach((key, index) => definitions.set(key, {
    id: `permission-${index}`,
    key,
    scope: companyKeys.has(key) ? 'company' : 'global',
    isProtected: key === 'users:manage',
    isActive: true,
  }));
  const roleIds: Record<string, number> = { superadmin: 1, admin: 2, user: 3, viewer: 4 };
  const roleDefaultPermissions: Record<string, Set<string>> = {
    superadmin: new Set(keys),
    admin: new Set(keys.filter((key) => key !== 'users:manage')),
    user: new Set(['sales:edit', 'stock:adjust', 'sales:create', 'items:view', 'students:view', 'students:edit', 'other-invoices:view', 'other-invoices:create']),
    viewer: new Set(['items:view', 'students:view', 'other-invoices:view']),
  };
  const roleDefault = roleDefaultPermissions[role];
  const source: PermissionDataSource = {
    findUser: (id) => track('user.findUnique', {
      id, isActive: options.activeUser !== false, roleId: roleIds[role], role: { name: role },
    }),
    findPermission: (key) => track('permissionDefinition.findUnique', definitions.get(key) ?? null),
    findUserAssignment: () => track('userPermissionAssignment.findUnique', options.userEffect ?? null),
    findRoleDefault: (_roleId, permissionId) => {
      const key = keys.find((_key, index) => `permission-${index}` === permissionId);
      return track('rolePermissionDefault.findUnique', key && roleDefault.has(key) ? 'allow' : null);
    },
    findCompany: (id) => track('company.findUnique', ids.includes(id)
      ? { isActive: id !== options.inactiveCompanyId }
      : null),
    findActiveCompanyIds: () => track('userCompany.findMany', ids.filter((id) => id !== options.inactiveCompanyId && id !== options.missingCompanyId)),
    findCompanyMembership: (_userId, companyId) => track('userCompany.findUnique',
      ids.includes(companyId) && companyId !== options.missingCompanyId
        ? { effect: companyId === options.deniedCompanyId ? 'deny' : companyId === options.grantedCompanyId ? 'grant' : null }
        : null),
  };
  return { source, ids, stats, reset() { for (const key of Object.keys(stats)) delete stats[key]; maxActive = 0; }, maxActive: () => maxActive };
}

function makeItemSummary(itemCount: number, companyCount: number): ItemSalesSummary {
  const companies = Array.from({ length: companyCount }, (_, index) => ({
    id: `company-${index}`, name: `Company ${index + 1}`, code: `C${index + 1}`, quantity: 0,
  }));
  const items = Array.from({ length: itemCount }, (_, index) => ({
    id: `item-${index}`, sku: String(index + 1).padStart(2, '0'), nameEn: `Exercise book ${index + 1}`,
    quantities: {} as Record<string, number>, total: 0,
  }));
  const aggregates = Array.from({ length: itemCount * companyCount }, (_, index) => ({
    companyId: `company-${index % companyCount}`,
    itemId: `item-${Math.floor(index / companyCount)}`,
    quantity: (index % 31) + 1,
  }));
  const matrix = buildItemSalesSummaryMatrix({
    companies: companies.map(({ id, name, code }) => ({ id, name, code })),
    items: items.map(({ id, sku, nameEn }) => ({ id, sku, nameEn })),
    aggregates,
    generatedAt: new Date('2026-11-26T12:00:00Z').toISOString(),
  });
  return {
    title: 'Item Sales Summary',
    period: { preset: 'all_time', label: 'All Time', from: null, to: null, timezone: 'Asia/Colombo' },
    ...matrix,
  } as ItemSalesSummary;
}

test('isolated backend performance baseline uses synthetic data and mocked dependencies only', async () => {
  const benchmarkDir = await mkdtemp(join(tmpdir(), 'bookshop-phase04b-'));
  const results: Record<string, unknown> = {
    node: process.version,
    v8: process.versions.v8,
    platform: process.platform,
    arch: process.arch,
    timestamp: new Date().toISOString(),
    note: 'Mocked/in-memory measurements only; no database or production API calls.',
  };

  // Authentication factory calls only the injected lookup. Its production
  // Prisma adapter is never invoked by this benchmark.
  const authCases: Record<string, Measurement> = {};
  for (const scenario of ['valid', 'expired', 'disabled', 'missing', 'invalid', 'revoked'] as const) {
    let lookups = 0;
    const expiresAt = scenario === 'expired' ? new Date(0) : new Date(Date.now() + 60_000);
    const middleware = createAuthenticate(async () => {
      lookups += 1;
      if (scenario === 'invalid' || scenario === 'revoked') return null;
      return {
        expiresAt,
        user: { id: 'synthetic-user', username: 'fixture', displayName: 'Fixture User',
          isActive: scenario !== 'disabled', role: { name: 'admin' } },
      };
    });
    const request = { cookies: scenario === 'missing' ? {} : { session_token: 'synthetic-token' } } as AuthRequest;
    const response = { status() { return this; }, json() { return this; } };
    const one = async () => {
      await middleware(request, response as never, () => undefined);
    };
    const sample = await measure(one, 30, 5);
    authCases[scenario] = { ...sample, delegateCallsPerRequest: scenario === 'missing' ? 0 : 1 };
    assert.equal(lookups, scenario === 'missing' ? 0 : 35);
  }
  results.authentication = authCases;

  // Permission evaluator backed by an in-memory source, with operation counts
  // per delegate and in-flight mock calls. No Prisma delegate is used.
  const permissionCases: Record<string, unknown> = {};
  for (const membershipCount of [1, 5, 10, 20, 50]) {
    const fixture = makePermissionSource(membershipCount, 'admin');
    const evaluator = createPermissionEvaluator(fixture.source);
    const companyMeasurement = await measure(
      () => evaluator.evaluateAnyCompany('synthetic-user', 'students:view'), 30, 5,
    );
    const callsPerEvaluation = Object.values(fixture.stats).reduce((sum, count) => sum + count, 0) / 35;
    assert.equal(callsPerEvaluation, 3 + 3 * membershipCount);
    permissionCases[`anyCompany_${membershipCount}`] = {
      measurement: companyMeasurement,
      callsPerEvaluation,
      callsGroupedPerEvaluation: Object.fromEntries(Object.entries(fixture.stats).map(([key, value]) => [key, value / 35])),
      maxSimultaneousMockOperations: fixture.maxActive(),
    };
  }
  const allPermissions = makePermissionSource(1);
  const evaluator = createPermissionEvaluator(allPermissions.source);
  const globalKeys = [
    'users:manage', 'audit:view', 'stock:adjust', 'items:view', 'items:edit', 'salaries:enter',
    'reports:view', 'finance:view', 'exports:create', 'companies:edit', 'settings:edit',
    'other-invoices:view', 'other-invoices:create', 'other-invoices:void', 'other-invoices:settings',
  ];
  const allGlobal = async () => Promise.all(globalKeys.map((key) => evaluator.evaluateGlobal('synthetic-user', key)));
  const globalTiming = await measure(allGlobal, 30, 5);
  const globalCallCount = Object.values(allPermissions.stats).reduce((sum, count) => sum + count, 0) / 35;
  permissionCases.allGlobalPermissions = {
    measurement: globalTiming,
    permissionsEvaluated: globalKeys.length,
    delegateCallsPerResolution: globalCallCount,
    callsGroupedPerResolution: Object.fromEntries(Object.entries(allPermissions.stats).map(([key, value]) => [key, value / 35])),
  };
  const previousEvaluatorFlag = process.env.PERMISSION_EVALUATOR_ENABLED;
  process.env.PERMISSION_EVALUATOR_ENABLED = 'false';
  const staticPermissionTiming = await measure(() => getAllowedGlobalPermissions('synthetic-user', 'admin'), 30, 5);
  const staticResultCount = (await getAllowedGlobalPermissions('synthetic-user', 'admin')).length;
  if (previousEvaluatorFlag === undefined) delete process.env.PERMISSION_EVALUATOR_ENABLED;
  else process.env.PERMISSION_EVALUATOR_ENABLED = previousEvaluatorFlag;
  permissionCases.staticRoleDefaults = {
    measurement: staticPermissionTiming,
    permissionsEvaluated: globalKeys.length,
    prismaDelegateCalls: 0,
    resultCount: staticResultCount,
  };
  results.permissions = permissionCases;

  const companyListing: Record<string, unknown> = {};
  for (const companyCount of [1, 5, 10, 20]) {
    const fixture = makePermissionSource(companyCount, 'admin');
    const companyEvaluator = createPermissionEvaluator(fixture.source);
    const permissionKeys = ['students:edit', 'sales:create', 'sales:void'] as const;
    const resolveListingPermissions = async () => Promise.all(fixture.ids.map(async (companyId) => {
      const canView = await companyEvaluator.evaluateCompany('synthetic-user', 'students:view', companyId);
      if (!canView.allowed) return null;
      const decisions = await Promise.all(permissionKeys.map((permission) =>
        companyEvaluator.evaluateCompany('synthetic-user', permission, companyId),
      ));
      return decisions.filter((decision) => decision.allowed).length;
    }));
    const timing = await measure(resolveListingPermissions, 12, 3);
    const calls = Object.values(fixture.stats).reduce((sum, value) => sum + value, 0) / 15;
    companyListing[String(companyCount)] = {
      measurement: timing,
      permissionChecksPerListing: companyCount * 4,
      delegateCallsPerListing: calls,
      callsPerCompany: calls / companyCount,
      maxSimultaneousMockOperations: fixture.maxActive(),
    };
  }
  results.companyListingPermissionResolution = companyListing;

  const reportBenchmarks: Record<string, unknown> = {};
  for (const aggregateCount of [1_000, 10_000, 50_000]) {
    const companyCount = 10;
    const itemCount = aggregateCount / companyCount;
    const input = makeItemSummary(itemCount, companyCount);
    const fixture = {
      companies: input.companies.map(({ id, name, code }) => ({ id, name, code })),
      items: input.items.map(({ id, sku, nameEn }) => ({ id, sku, nameEn })),
      aggregates: Array.from({ length: aggregateCount }, (_, index) => ({
        companyId: `company-${index % companyCount}`,
        itemId: `item-${Math.floor(index / companyCount)}`,
        quantity: (index % 31) + 1,
      })),
      generatedAt: new Date('2026-11-26T12:00:00Z').toISOString(),
    };
    const memoryBefore = process.memoryUsage();
    const timing = await measure(() => buildItemSalesSummaryMatrix(fixture), 12, 3);
    const output = buildItemSalesSummaryMatrix(fixture);
    const responseBytes = Buffer.byteLength(JSON.stringify(output));
    const memoryAfter = process.memoryUsage();
    reportBenchmarks[`itemSummaryMatrix_${aggregateCount}`] = {
      timing,
      fixtureAggregateRows: aggregateCount,
      companies: companyCount,
      items: itemCount,
      outputCells: itemCount * companyCount,
      responseBytes,
      heapUsedDeltaAfterRun: memoryAfter.heapUsed - memoryBefore.heapUsed,
      heapUsed: memoryAfter.heapUsed,
      outputGrandTotal: output.totals.grandTotal,
    };
  }
  results.reportMatrix = reportBenchmarks;

  const stockRows: StockAdditionReportRow[] = Array.from({ length: 120 }, (_, index) => ({
    id: `movement-${index}`,
    quantityDelta: index + 1,
    createdAt: new Date(Date.UTC(2026, 10, 1 + (index % 25), 6, 15)),
    createdBy: 'synthetic-user',
    item: { id: `item-${index % 20}`, sku: String(index % 20 + 1).padStart(2, '0'), nameEn: `Synthetic English book ${index % 20}` },
    creator: { displayName: 'Synthetic User', username: 'fixture' },
  }));
  const stockPdf = await measure(async () => renderStockAdditionPdf(stockRows, { name: 'Synthetic Business' }, null, new Date('2026-11-26T12:00:00Z')), 5, 1);
  const stockPdfBuffer = await renderStockAdditionPdf(stockRows, { name: 'Synthetic Business' }, null, new Date('2026-11-26T12:00:00Z'));

  const summary = makeItemSummary(100, 5);
  const summaryPdf = await measure(() => renderItemSalesSummaryPdf(summary, { name: 'Synthetic Business' }, null), 5, 1);
  const summaryPdfBuffer = await renderItemSalesSummaryPdf(summary, { name: 'Synthetic Business' }, null);

  const handOverInput: HandOverInput = {
    companyId: '11111111-1111-4111-8111-111111111111',
    selectedItemIds: Array.from({ length: 10 }, (_, index) => `item-${index}`),
    language: 'en',
  };
  const handOverReport = buildHandOverReport({
    items: handOverInput.selectedItemIds.map((id, index) => ({ id, sku: String(index + 1).padStart(2, '0'), nameEn: `Synthetic item ${index + 1}`, nameSi: null })),
    students: Array.from({ length: 250 }, (_, index) => ({ id: `student-${index}`, studentNumber: String(index + 1).padStart(4, '0'), barcode: null, amountWithPacking: 0 })),
    quantities: Array.from({ length: 2500 }, (_, index) => ({ studentId: `student-${Math.floor(index / 10)}`, itemId: `item-${index % 10}`, quantity: index % 7 })),
  });
  async function makeWorkbook(): Promise<Buffer> {
    const chunks: Buffer[] = [];
    const stream = new PassThrough();
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    await writeHandOverWorkbook(stream, handOverInput, handOverReport, 'Synthetic Business', 'Fixture Company', new Date('2026-11-26T12:00:00Z'));
    return Buffer.concat(chunks);
  }
  const workbookTiming = await measure(makeWorkbook, 5, 1);
  const workbookBuffer = await makeWorkbook();
  results.documents = {
    stockAdditionPdf: { fixtureRows: stockRows.length, timing: stockPdf, bytes: stockPdfBuffer.length },
    itemSalesSummaryPdf: { fixtureItems: 100, companies: 5, timing: summaryPdf, bytes: summaryPdfBuffer.length },
    handOverExcel: { fixtureStudents: 250, items: 10, timing: workbookTiming, bytes: workbookBuffer.length },
    temporaryDiskBytes: 0,
  };

  const concurrency: Record<string, unknown> = {};
  for (const count of [1, 5, 10, 20]) {
    const fixture = makePermissionSource(20, 'admin');
    const concurrentEvaluator = createPermissionEvaluator(fixture.source);
    const start = performance.now();
    const results = await Promise.all(Array.from({ length: count }, () =>
      concurrentEvaluator.evaluateAnyCompany('synthetic-user', 'students:view'),
    ));
    concurrency[String(count)] = {
      requests: count,
      elapsedMs: performance.now() - start,
      mockDelegateCalls: Object.values(fixture.stats).reduce((sum, value) => sum + value, 0),
      maxSimultaneousMockOperations: fixture.maxActive(),
      allAllowed: results.every((result) => result.allowed),
    };
  }
  results.concurrentPermissionWorkload = concurrency;

  const roleScenarios: Record<string, unknown> = {};
  for (const role of ['superadmin', 'admin', 'user', 'viewer'] as const) {
    const fixture = makePermissionSource(5, role);
    const roleEvaluator = createPermissionEvaluator(fixture.source);
    fixture.reset();
    const result = await roleEvaluator.evaluateCompany('synthetic-user', 'students:view', fixture.ids[0]);
    roleScenarios[role] = { decision: result, calls: { ...fixture.stats } };
  }
  for (const [caseName, options] of Object.entries({
    explicitDeny: { deniedCompanyId: '00000001-0000-4000-8000-000000000001' },
    missingMembership: { missingCompanyId: '00000001-0000-4000-8000-000000000001' },
    inactiveCompany: { inactiveCompanyId: '00000001-0000-4000-8000-000000000001' },
    disabledUser: { activeUser: false },
  })) {
    const fixture = makePermissionSource(1, 'admin', options);
    const scenarioEvaluator = createPermissionEvaluator(fixture.source);
    const decision = await scenarioEvaluator.evaluateCompany('synthetic-user', 'students:view', fixture.ids[0]);
    roleScenarios[caseName] = { decision, calls: { ...fixture.stats } };
  }
  const unknownFixture = makePermissionSource(1);
  const unknownEvaluator = createPermissionEvaluator(unknownFixture.source);
  roleScenarios.unknownPermission = {
    decision: await unknownEvaluator.evaluateGlobal('synthetic-user', 'unknown:permission'),
    calls: { ...unknownFixture.stats },
  };
  for (const [scenario, userEffect] of [['globalGrant', 'allow'], ['globalDeny', 'deny']] as const) {
    const fixture = makePermissionSource(1, 'admin', { userEffect });
    const scenarioEvaluator = createPermissionEvaluator(fixture.source);
    roleScenarios[scenario] = {
      decision: await scenarioEvaluator.evaluateGlobal('synthetic-user', 'finance:view'),
      calls: { ...fixture.stats },
    };
  }
  const companyGrantFixture = makePermissionSource(1, 'admin', { grantedCompanyId: '00000001-0000-4000-8000-000000000001' });
  const companyGrantEvaluator = createPermissionEvaluator(companyGrantFixture.source);
  roleScenarios.companyGrant = {
    decision: await companyGrantEvaluator.evaluateCompany('synthetic-user', 'students:view', companyGrantFixture.ids[0]),
    calls: { ...companyGrantFixture.stats },
  };
  results.permissionScenarios = roleScenarios;
  results.memoryAfterAll = process.memoryUsage();
  results.benchmarkOutput = benchmarkDir;
  await writeFile(join(benchmarkDir, 'results.json'), JSON.stringify(results, null, 2));

  assert.equal(stockPdfBuffer.subarray(0, 4).toString(), '%PDF');
  assert.equal(summaryPdfBuffer.subarray(0, 4).toString(), '%PDF');
  assert.ok(workbookBuffer.length > 0);
  assert.equal(handOverReport.rows.length, 250);
  console.log(`PHASE04B_RESULTS=${JSON.stringify(results)}`);
});
