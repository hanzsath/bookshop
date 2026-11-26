import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, checkGlobalPermission, hasRolePermission } from '../../middleware/authorize.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { isPermissionEvaluatorEnabled } from '../../lib/permission-evaluator.js';
import { validate } from '../../middleware/validate.js';
import { reportExportConcurrencyLimit } from '../../lib/request-concurrency.js';
import {
  getOverviewData,
  type ReportGrouping,
} from './overview-data.js';
import {
  getReportDateRange,
  monthStart as reportMonthStart,
  OverviewDrilldownSchema,
  OverviewQuerySchema,
  validateDateRange,
} from './overview-rules.js';
import { getInventoryStockStatus } from './stock-rules.js';
import { inactiveCompanyHistoryAllowed, requireItemSalesSummaryRole, resolveItemSummaryCompanySelection } from './item-sales-summary-access.js';
import { ItemSalesSummaryQuerySchema, type ItemSalesSummaryQuery } from './item-sales-summary-rules.js';
import { getItemSalesSummary } from './item-sales-summary-service.js';
import { renderItemSalesSummaryExcel } from './item-sales-summary-excel.js';
import { itemSummaryFilename, renderItemSalesSummaryPdf } from './item-sales-summary-pdf.js';
import { getBusinessLogoForDocument } from '../settings/logo-routes.js';
import { mayExposeReportFinancials } from '../../lib/financial-response.js';
import type { NextFunction, Response } from 'express';

const router = Router();
router.use(authenticate);

// Common date-range validation: from <= to, both ISO date strings
const RangeSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  companyId: z.string().uuid().optional(),
}).superRefine(validateDateRange);

function parseRange(from: string, to: string) {
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);
  return { fromDate, toDate };
}

async function getAccessibleCompanyIds(
  req: AuthRequest
): Promise<string[] | undefined> {
  if (req.user!.role === 'superadmin') return undefined;

  const memberships = await prisma.userCompany.findMany({
    where: {
      userId: req.user!.id,
      company: { isActive: true },
    },
    select: { companyId: true },
  });

  // Apply effective company permissions, including explicit deny overrides.
  const accessibleCompanyIds = await Promise.all(
    memberships.map(async ({ companyId }) => {
      const allowed = await hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId,
        permission: 'students:view',
      });

      return allowed ? companyId : null;
    })
  );

  return accessibleCompanyIds.filter(
    (companyId): companyId is string => companyId !== null
  );
}

async function getItemSummaryCompanyIds(req: AuthRequest): Promise<string[] | undefined> {
  if (req.user!.role === 'superadmin') return undefined;
  const memberships = await prisma.userCompany.findMany({
    where: { userId: req.user!.id },
    select: {
      companyId: true,
      company: { select: { isActive: true } },
      permissions: {
        where: { permission: 'students:view' },
        select: { effect: true },
        take: 1,
      },
    },
  });
  const active = memberships.filter(({ company }) => company.isActive);
  const activeAllowed = await Promise.all(active.map(async ({ companyId }) => (
    await hasCompanyPermission({
      userId: req.user!.id,
      role: req.user!.role,
      companyId,
      permission: 'students:view',
    }) ? companyId : null
  )));

  const inactive = memberships.filter(({ company }) => !company.isActive);
  const evaluatorEnabled = isPermissionEvaluatorEnabled();
  let inactiveRoleDefault: string | null = null;
  let permissionDefinitionAvailable = !evaluatorEnabled;
  if (inactive.length && evaluatorEnabled) {
    const [user, permission] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.user!.id }, select: { roleId: true } }),
      prisma.permissionDefinition.findUnique({ where: { key: 'students:view' }, select: { id: true } }),
    ]);
    permissionDefinitionAvailable = Boolean(permission);
    if (user && permission) {
      const roleDefault = await prisma.rolePermissionDefault.findUnique({
        where: { roleId_permissionId: { roleId: user.roleId, permissionId: permission.id } },
        select: { effect: true },
      });
      inactiveRoleDefault = roleDefault?.effect ?? null;
    }
  }
  const inactiveAllowed = inactive.filter(({ permissions }) => inactiveCompanyHistoryAllowed({
    hasMembership: true,
    companyOverride: permissions[0]?.effect ?? null,
    permissionEvaluatorEnabled: evaluatorEnabled,
    permissionDefinitionAvailable,
    roleDefault: inactiveRoleDefault,
    legacyRoleAllowed: hasRolePermission(req.user!.role, 'students:view'),
  })).map(({ companyId }) => companyId);

  return [...activeAllowed.filter((id): id is string => id !== null), ...inactiveAllowed];
}

async function selectedCompanyIsAccessible(
  companyId: string,
  accessibleCompanyIds?: string[],
): Promise<boolean> {
  if (accessibleCompanyIds && !accessibleCompanyIds.includes(companyId)) return false;
  return Boolean(await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true },
  }));
}

async function canViewFinancials(req: AuthRequest): Promise<boolean> {
  const decision = await checkGlobalPermission(
    req.user!.id,
    req.user!.role,
    'finance:view',
  );
  return mayExposeReportFinancials(req.user!.role, decision.allowed);
}

function requireAdministrativeReportRole(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'superadmin' && req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'You do not have permission to access financial reports.' });
  }
  return next();
}

const DRILLDOWN_LIMIT = 250;

async function getSummaryBusinessInfo() {
  const setting = await prisma.appSetting.findUnique({ where: { key: 'business_info' } });
  const value = setting?.value && typeof setting.value === 'object' && !Array.isArray(setting.value)
    ? setting.value as Record<string, unknown>
    : {};
  return {
    name: typeof value.name === 'string' && value.name.trim() ? value.name : 'Kumari Enterprise',
    tagline: typeof value.tagline === 'string' ? value.tagline : null,
    address: typeof value.address === 'string' ? value.address : null,
    phone: typeof value.phone === 'string' ? value.phone : null,
    email: typeof value.email === 'string' ? value.email : null,
  };
}

function summaryQuery(req: AuthRequest): ItemSalesSummaryQuery {
  return req.query as unknown as ItemSalesSummaryQuery;
}

async function getSelectedSummaryCompanyIds(req: AuthRequest, query: ItemSalesSummaryQuery): Promise<string[] | undefined> {
  const accessible = await getItemSummaryCompanyIds(req);
  return resolveItemSummaryCompanySelection(query.companyIds, accessible);
}

function setSummaryDownloadHeaders(res: import('express').Response, extension: 'xlsx' | 'pdf') {
  const filename = itemSummaryFilename(extension);
  res.setHeader('Content-Type', extension === 'xlsx'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return filename;
}

// This report is intentionally restricted by the authenticated role, not by
// reports:view: permission grants must not expand access to users or viewers.
router.get('/item-sales-summary', requireItemSalesSummaryRole, validate(ItemSalesSummaryQuerySchema, 'query'), asyncHandler(async (req: AuthRequest, res) => {
  const companyIds = await getSelectedSummaryCompanyIds(req, summaryQuery(req));
  res.json(await getItemSalesSummary(summaryQuery(req), companyIds));
}));

router.get('/item-sales-summary/export.xlsx', requireItemSalesSummaryRole, reportExportConcurrencyLimit, validate(ItemSalesSummaryQuerySchema, 'query'), asyncHandler(async (req: AuthRequest, res) => {
  const query = summaryQuery(req);
  const companyIds = await getSelectedSummaryCompanyIds(req, query);
  const [data, business] = await Promise.all([getItemSalesSummary(query, companyIds), getSummaryBusinessInfo()]);
  const buffer = await renderItemSalesSummaryExcel(data, business);
  setSummaryDownloadHeaders(res, 'xlsx');
  res.send(buffer);
}));

router.get('/item-sales-summary/export.pdf', requireItemSalesSummaryRole, reportExportConcurrencyLimit, validate(ItemSalesSummaryQuerySchema, 'query'), asyncHandler(async (req: AuthRequest, res) => {
  const query = summaryQuery(req);
  const companyIds = await getSelectedSummaryCompanyIds(req, query);
  const [data, business, logo] = await Promise.all([
    getItemSalesSummary(query, companyIds),
    getSummaryBusinessInfo(),
    getBusinessLogoForDocument(),
  ]);
  const buffer = await renderItemSalesSummaryPdf(data, business, logo);
  setSummaryDownloadHeaders(res, 'pdf');
  res.send(buffer);
}));

router.get(
  '/overview',
  authorize('reports:view'),
  validate(OverviewQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as {
      from: string;
      to: string;
      companyId?: string;
      grouping: ReportGrouping;
    };
    const accessibleCompanyIds = await getAccessibleCompanyIds(req);
    if (
      query.companyId &&
      !(await selectedCompanyIsAccessible(query.companyId, accessibleCompanyIds))
    ) {
      return res.status(403).json({ error: 'You do not have access to this company.' });
    }

    const { fromDate, toDate } = getReportDateRange(query.from, query.to);
    const data = await getOverviewData({
      fromDate,
      toDate,
      grouping: query.grouping,
      accessibleCompanyIds,
      selectedCompanyId: query.companyId,
      canViewFinancials: await canViewFinancials(req),
    });

    res.json({
      ...data,
      range: { from: query.from, to: query.to },
    });
  }),
);

router.get(
  '/overview/drilldown',
  authorize('reports:view'),
  validate(OverviewDrilldownSchema, 'query'),
  asyncHandler(async (req, res) => {
    const query = req.query as {
      from: string;
      to: string;
      companyId?: string;
      type: 'revenue' | 'packing' | 'salary' | 'expense' | 'item' | 'cogs' | 'profit';
      itemId?: string;
    };
    const accessibleCompanyIds = await getAccessibleCompanyIds(req);
    if (
      query.companyId &&
      !(await selectedCompanyIsAccessible(query.companyId, accessibleCompanyIds))
    ) {
      return res.status(403).json({ error: 'You do not have access to this company.' });
    }

    const financeAllowed = await canViewFinancials(req);
    if (
      (query.type === 'revenue' || query.type === 'packing' || query.type === 'salary' ||
        query.type === 'expense' ||
        query.type === 'cogs' ||
        query.type === 'profit') &&
      !financeAllowed
    ) {
      return res.status(403).json({ error: 'You do not have permission to view financial details.' });
    }

    const { fromDate, toDate } = getReportDateRange(query.from, query.to);
    const companyScope = query.companyId
      ? [query.companyId]
      : accessibleCompanyIds;

    if (query.type === 'profit') {
      const financial = await getOverviewData({
        fromDate,
        toDate,
        grouping: 'day',
        accessibleCompanyIds,
        selectedCompanyId: query.companyId,
        canViewFinancials: true,
      });
      return res.json({
        type: query.type,
        rows: [],
        truncated: false,
        unallocated: true,
        financial: financial.financial,
      });
    }

    if (query.type === 'revenue' || query.type === 'packing') {
      const rows = await prisma.sale.findMany({
        where: {
          status: 'completed',
          completedAt: { gte: fromDate, lte: toDate },
          companyId: companyScope ? { in: companyScope } : undefined,
          ...(query.type === 'packing' ? { packingCharge: { gt: 0 } } : {}),
        },
        orderBy: { completedAt: 'desc' },
        take: DRILLDOWN_LIMIT + 1,
        select: {
          id: true,
          saleNumber: true,
          completedAt: true,
          subtotal: true,
          packingCharge: true,
          grandTotal: true,
          company: { select: { id: true, name: true, code: true } },
        },
      });
      return res.json({
        type: query.type,
        rows: rows.slice(0, DRILLDOWN_LIMIT),
        truncated: rows.length > DRILLDOWN_LIMIT,
        unallocated: false,
      });
    }

    if (query.type === 'salary') {
      const rows = await prisma.salaryEntry.findMany({
        where: {
          status: 'paid',
          salaryPeriod: {
            gte: reportMonthStart(fromDate),
            lte: toDate,
          },
        },
        orderBy: [{ salaryPeriod: 'desc' }, { employee: { fullName: 'asc' } }],
        take: DRILLDOWN_LIMIT + 1,
        select: {
          id: true,
          salaryPeriod: true,
          amount: true,
          employee: {
            select: { employeeNumber: true, fullName: true },
          },
        },
      });
      return res.json({
        type: query.type,
        rows: rows.slice(0, DRILLDOWN_LIMIT),
        truncated: rows.length > DRILLDOWN_LIMIT,
        unallocated: true,
      });
    }

    if (query.type === 'expense') {
      const rows = await prisma.expense.findMany({
        where: {
          status: 'recorded',
          expenseDate: { gte: fromDate, lte: toDate },
        },
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        take: DRILLDOWN_LIMIT + 1,
        select: {
          id: true,
          category: true,
          description: true,
          amount: true,
          expenseDate: true,
        },
      });
      return res.json({
        type: query.type,
        rows: rows.slice(0, DRILLDOWN_LIMIT),
        truncated: rows.length > DRILLDOWN_LIMIT,
        unallocated: true,
      });
    }

    const rows = await prisma.saleItem.findMany({
      where: {
        ...(query.type === 'item' ? { itemId: query.itemId } : {}),
        sale: {
          status: 'completed',
          completedAt: { gte: fromDate, lte: toDate },
          companyId: companyScope ? { in: companyScope } : undefined,
        },
      },
      orderBy: { sale: { completedAt: 'desc' } },
      take: DRILLDOWN_LIMIT + 1,
      select: {
        quantity: true,
        ...(financeAllowed ? { unitPrice: true, lineTotal: true } : {}),
        ...(financeAllowed ? { unitCost: true } : {}),
        sale: {
          select: {
            saleNumber: true,
            completedAt: true,
            company: { select: { id: true, name: true, code: true } },
          },
        },
        item: {
          select: { id: true, sku: true, nameEn: true, nameSi: true },
        },
      },
    });
    return res.json({
      type: query.type,
      rows: rows.slice(0, DRILLDOWN_LIMIT),
      truncated: rows.length > DRILLDOWN_LIMIT,
      unallocated: false,
      canViewFinancials: financeAllowed,
    });
  }),
);

// ============================================================
// 1. Sales by company
// ============================================================
router.get(
  '/sales-by-company',
  authorize('reports:view'),
  validate(RangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { fromDate, toDate } = parseRange(req.query.from as string, req.query.to as string);
    const companyIds = await getAccessibleCompanyIds(req);

    const { getSalesByCompanyData } = await import('./sales-by-company-data.js');
    const result = await getSalesByCompanyData(
      fromDate,
      toDate,
      companyIds
    );
    const financial = await canViewFinancials(req);
    if (!financial) {
      return res.json({
        rows: result.rows.map(({ itemsRevenue: _items, packingRevenue: _packing, totalRevenue: _total, avgSaleValue: _average, ...row }) => row),
        totals: { salesCount: result.totals.salesCount },
        from: req.query.from,
        to: req.query.to,
      });
    }
    res.json({ ...result, from: req.query.from, to: req.query.to });
  })
);

// ============================================================
// 2. Profit summary
// ============================================================
router.get(
  '/profit',
  authorize('finance:view'),
  validate(RangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { fromDate, toDate } = parseRange(req.query.from as string, req.query.to as string);
    const companyIds = await getAccessibleCompanyIds(req);

    // Revenue & COGS from completed sales in assigned companies
    const [saleItems, packingResult, salaryResult, expenseResult] = await Promise.all([
      prisma.saleItem.findMany({
        where: {
          sale: {
            companyId: companyIds ? { in: companyIds } : undefined,
            status: 'completed',
            completedAt: { gte: fromDate, lte: toDate },
          },
        },
        select: {
          quantity: true,
          unitCost: true,
          lineTotal: true,
        },
      }),
      prisma.sale.aggregate({
        where: {
          companyId: companyIds ? { in: companyIds } : undefined,
          status: 'completed',
          completedAt: { gte: fromDate, lte: toDate },
        },
        _sum: { packingCharge: true },
        _count: true,
      }),
      prisma.salaryEntry.aggregate({
        where: {
          status: 'paid',
          salaryPeriod: { gte: monthStart(fromDate), lte: toDate },
        },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.expense.aggregate({
        where: {
          status: 'recorded',
          expenseDate: { gte: fromDate, lte: toDate },
        },
        _sum: { amount: true },
        _count: true,
      }),
    ]);

    let itemsRevenue = 0;
    let cogs = 0;
    for (const si of saleItems) {
      itemsRevenue += Number(si.lineTotal);
      cogs += Number(si.unitCost) * si.quantity;
    }

    const packingRevenue = Number(packingResult._sum.packingCharge ?? 0);
    const salesCount = packingResult._count;

    const salaryExpense = Number(salaryResult._sum.amount ?? 0);

    const otherExpenses = Number(expenseResult._sum.amount ?? 0);

    const grossProfit = round2(itemsRevenue - cogs);
    const operatingProfit = round2(grossProfit + packingRevenue - salaryExpense - otherExpenses);

    res.json({
      range: { from: req.query.from, to: req.query.to },
      salesCount,
      itemsRevenue: round2(itemsRevenue),
      cogs: round2(cogs),
      grossProfit,
      packingRevenue: round2(packingRevenue),
      salaryExpense: round2(salaryExpense),
      salaryEntryCount: salaryResult._count,
      otherExpenses: round2(otherExpenses),
      expenseEntryCount: expenseResult._count,
      operatingProfit,
      margins: {
        grossMarginPct: itemsRevenue > 0 ? round2((grossProfit / itemsRevenue) * 100) : 0,
        operatingMarginPct:
          itemsRevenue + packingRevenue > 0
            ? round2((operatingProfit / (itemsRevenue + packingRevenue)) * 100)
            : 0,
      },
    });
  })
);

// ============================================================
// 3. Item performance
// ============================================================
router.get(
  '/items',
  authorize('reports:view'),
  validate(RangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { fromDate, toDate } = parseRange(req.query.from as string, req.query.to as string);
    const companyIds = await getAccessibleCompanyIds(req);
    const financeAuthorized = await canViewFinancials(req);

    const saleItems = await prisma.saleItem.findMany({
      where: {
        sale: {
          companyId: companyIds ? { in: companyIds } : undefined,
          status: 'completed',
          completedAt: { gte: fromDate, lte: toDate },
        },
      },
      select: {
        itemId: true,
        quantity: true,
        ...(financeAuthorized ? { lineTotal: true, unitCost: true } : {}),
        item: {
          select: {
            sku: true,
            nameEn: true,
            nameSi: true,
          },
        },
      },
    });

    // Aggregate by item
    const map = new Map<
      string,
      {
        itemId: string;
        item: { sku: string; nameEn: string; nameSi: string };
        quantity: number;
        revenue: number;
        cost: number;
      }
    >();

    for (const si of saleItems) {
      const existing = map.get(si.itemId);
      if (existing) {
        existing.quantity += si.quantity;
        if (financeAuthorized) {
          existing.revenue += Number(si.lineTotal);
          existing.cost += Number(si.unitCost) * si.quantity;
        }
      } else {
        map.set(si.itemId, {
          itemId: si.itemId,
          item: si.item,
          quantity: si.quantity,
          revenue: financeAuthorized ? Number(si.lineTotal) : 0,
          cost: financeAuthorized ? Number(si.unitCost) * si.quantity : 0,
        });
      }
    }

    const rows = Array.from(map.values())
      .map((r) => ({
        itemId: r.itemId,
        sku: r.item.sku,
        nameEn: r.item.nameEn,
        nameSi: r.item.nameSi,
        quantity: r.quantity,
        ...(financeAuthorized ? {
          revenue: round2(r.revenue),
          cost: round2(r.cost),
          profit: round2(r.revenue - r.cost),
          marginPct: r.revenue > 0 ? round2(((r.revenue - r.cost) / r.revenue) * 100) : 0,
        } : {}),
      }))
      .sort((a, b) => financeAuthorized
        ? (b.revenue ?? 0) - (a.revenue ?? 0)
        : b.quantity - a.quantity);

    const responseTotals = financeAuthorized
      ? rows.reduce(
          (acc, r) => ({
            quantity: acc.quantity + r.quantity,
            revenue: round2(acc.revenue + (r.revenue ?? 0)),
            cost: round2(acc.cost + (r.cost ?? 0)),
            profit: round2(acc.profit + (r.profit ?? 0)),
          }),
          { quantity: 0, revenue: 0, cost: 0, profit: 0 },
        )
      : { quantity: rows.reduce((sum, row) => sum + row.quantity, 0) };

    res.json({
      rows,
      totals: responseTotals,
      from: req.query.from,
      to: req.query.to,
    });
  })
);

// ============================================================
// 4. Stock report
// ============================================================
router.get(
  '/stock',
  authorize('reports:view'),
  asyncHandler(async (req, res) => {
    const filter = (req.query.filter as string) || 'all'; // all | low | out | ok
    const includeFinancials = await canViewFinancials(req);

    const items = await prisma.item.findMany({
      where: { isActive: true },
      select: {
        id: true, sku: true, nameEn: true, nameSi: true,
        ...(includeFinancials ? { costPrice: true, sellingPrice: true } : {}),
        inventory: { select: { quantity: true, lowStockThreshold: true } },
      },
      orderBy: { nameSi: 'asc' },
    });

    const rows = items
      .map((it) => {
        const qty = it.inventory?.quantity ?? 0;
        const threshold = it.inventory?.lowStockThreshold ?? 10;
        const status = getInventoryStockStatus(qty, threshold);
        return {
          itemId: it.id,
          sku: it.sku,
          nameEn: it.nameEn,
          nameSi: it.nameSi,
          quantity: qty,
          lowStockThreshold: threshold,
          ...(includeFinancials ? {
            costPrice: Number(it.costPrice),
            sellingPrice: Number(it.sellingPrice),
            stockValueAtCost: round2(qty * Number(it.costPrice)),
            stockValueAtSelling: round2(qty * Number(it.sellingPrice)),
          } : {}),
          status,
        };
      })
      .filter((r) => (filter === 'all' ? true : r.status === filter));

    const totals = rows.reduce(
      (acc, r) => ({
        itemCount: acc.itemCount + 1,
        quantity: acc.quantity + r.quantity,
        ...(includeFinancials ? {
          stockValueAtCost: round2((acc.stockValueAtCost ?? 0) + (r.stockValueAtCost ?? 0)),
          stockValueAtSelling: round2((acc.stockValueAtSelling ?? 0) + (r.stockValueAtSelling ?? 0)),
        } : {}),
      }),
      { itemCount: 0, quantity: 0, ...(includeFinancials ? { stockValueAtCost: 0, stockValueAtSelling: 0 } : {}) }
    );

    res.json({ rows, totals, filter });
  })
);

// ============================================================
// EXPORT: Company student × item matrix (.xlsx)
// ============================================================
const ExportRangeSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).superRefine(validateDateRange);

const ExportCompanyParamsSchema = z.object({
  companyId: z.string().uuid(),
});

router.get(
  '/export/company/:companyId',
  authorize('reports:view'),
  reportExportConcurrencyLimit,
  validate(ExportCompanyParamsSchema, 'params'),
  validate(ExportRangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    try {
      const allowed = await hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId: req.params.companyId,
        permission: 'students:view',
      });

      if (!allowed) {
        return res.status(403).json({
          error: 'You do not have permission to export this company',
        });
      }

      const { buildCompanyMatrixWorkbook } = await import('./exports.js');
      const result = await buildCompanyMatrixWorkbook(
        req.params.companyId,
        req.query.from as string,
        req.query.to as string
      );

      if (!result) {
        return res.status(404).json({
          error: 'No completed sales in this date range for this company.',
        });
      }

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`
      );
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  })
);

// ============================================================
// EXPORT: Item performance (.xlsx)
// ============================================================
router.get(
  '/export/items',
  requireAdministrativeReportRole,
  authorize('finance:view'),
  reportExportConcurrencyLimit,
  validate(ExportRangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    try {
      const companyIds = await getAccessibleCompanyIds(req);
      const { buildItemsPerformanceWorkbook } = await import('./exports.js');
      const result = await buildItemsPerformanceWorkbook(
        req.query.from as string,
        req.query.to as string,
        companyIds
      );

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`
      );
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  })
);

// ============================================================
// EXPORT: Sales report (.pdf) — per company, date-scoped
// ============================================================
router.get(
  '/export/sales/:companyId',
  authorize('reports:view'),
  requireAdministrativeReportRole,
  authorize('finance:view'),
  reportExportConcurrencyLimit,
  validate(ExportCompanyParamsSchema, 'params'),
  validate(ExportRangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    try {
      const allowed = await hasCompanyPermission({
        userId: req.user!.id,
        role: req.user!.role,
        companyId: req.params.companyId,
        permission: 'students:view',
      });

      if (!allowed) {
        return res.status(403).json({
          error: 'You do not have permission to export this company',
        });
      }

      const { buildSalesPdf } = await import('./sales-pdf.js');
      const result = await buildSalesPdf(
        req.params.companyId,
        req.query.from as string,
        req.query.to as string
      );

      if (!result) {
        return res.status(404).json({
          error: 'No completed sales in this date range for this company.',
        });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`
      );
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  })
);


// ============================================================
// EXPORT: Sales by company (.pdf)
// ============================================================
router.get(
  '/export/sales-by-company/pdf',
  authorize('reports:view'),
  requireAdministrativeReportRole,
  authorize('finance:view'),
  reportExportConcurrencyLimit,
  validate(ExportRangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    try {
      const companyIds = await getAccessibleCompanyIds(req);
      const { buildSalesByCompanyPdf } = await import('./sales-by-company-pdf.js');

      const result = await buildSalesByCompanyPdf(
        req.query.from as string,
        req.query.to as string,
        companyIds
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`
      );
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  })
);

// ============================================================
// EXPORT: Sales by company (.xlsx)
// ============================================================
router.get(
  '/export/sales-by-company/excel',
  authorize('reports:view'),
  requireAdministrativeReportRole,
  authorize('finance:view'),
  reportExportConcurrencyLimit,
  validate(ExportRangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    try {
      const companyIds = await getAccessibleCompanyIds(req);
      const { buildSalesByCompanyWorkbook } = await import('./exports.js');

      const result = await buildSalesByCompanyWorkbook(
        req.query.from as string,
        req.query.to as string,
        companyIds
      );

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`
      );
      res.setHeader('Content-Length', String(result.buffer.length));
      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  })
);

// ---------- helpers ----------
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function monthStart(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export default router;
