import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, checkGlobalPermission } from '../../middleware/authorize.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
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
  return decision.allowed;
}

const DRILLDOWN_LIMIT = 250;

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
      (query.type === 'salary' ||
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
        unitPrice: true,
        lineTotal: true,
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
    const saleItems = await prisma.saleItem.findMany({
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
        unitPrice: true,
        lineTotal: true,
      },
    });

    let itemsRevenue = 0;
    let cogs = 0;
    for (const si of saleItems) {
      itemsRevenue += Number(si.lineTotal);
      cogs += Number(si.unitCost) * si.quantity;
    }

    // Packing revenue
    const packingResult = await prisma.sale.aggregate({
      where: {
        companyId: companyIds ? { in: companyIds } : undefined,
        status: 'completed',
        completedAt: { gte: fromDate, lte: toDate },
      },
      _sum: { packingCharge: true },
      _count: true,
    });
    const packingRevenue = Number(packingResult._sum.packingCharge ?? 0);
    const salesCount = packingResult._count;

    // Salary expenses (status = paid, in period by salary_period)
    const salaryResult = await prisma.salaryEntry.aggregate({
      where: {
        status: 'paid',
        salaryPeriod: { gte: monthStart(fromDate), lte: toDate },
      },
      _sum: { amount: true },
      _count: true,
    });
    const salaryExpense = Number(salaryResult._sum.amount ?? 0);

    // Other expenses
    const expenseResult = await prisma.expense.aggregate({
      where: {
        status: 'recorded',
        expenseDate: { gte: fromDate, lte: toDate },
      },
      _sum: { amount: true },
      _count: true,
    });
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

    const saleItems = await prisma.saleItem.findMany({
      where: {
        sale: {
          companyId: companyIds ? { in: companyIds } : undefined,
          status: 'completed',
          completedAt: { gte: fromDate, lte: toDate },
        },
      },
      include: {
        item: {
          select: {
            id: true,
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
        item: { id: string; sku: string; nameEn: string; nameSi: string };
        quantity: number;
        revenue: number;
        cost: number;
      }
    >();

    for (const si of saleItems) {
      const existing = map.get(si.itemId);
      const revenue = Number(si.lineTotal);
      const cost = Number(si.unitCost) * si.quantity;
      if (existing) {
        existing.quantity += si.quantity;
        existing.revenue += revenue;
        existing.cost += cost;
      } else {
        map.set(si.itemId, {
          item: si.item,
          quantity: si.quantity,
          revenue,
          cost,
        });
      }
    }

    const rows = Array.from(map.values())
      .map((r) => ({
        itemId: r.item.id,
        sku: r.item.sku,
        nameEn: r.item.nameEn,
        nameSi: r.item.nameSi,
        quantity: r.quantity,
        revenue: round2(r.revenue),
        cost: round2(r.cost),
        profit: round2(r.revenue - r.cost),
        marginPct: r.revenue > 0 ? round2(((r.revenue - r.cost) / r.revenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const totals = rows.reduce(
      (acc, r) => ({
        quantity: acc.quantity + r.quantity,
        revenue: round2(acc.revenue + r.revenue),
        cost: round2(acc.cost + r.cost),
        profit: round2(acc.profit + r.profit),
      }),
      { quantity: 0, revenue: 0, cost: 0, profit: 0 }
    );

    const canViewFinancials =
      req.user?.role === 'superadmin' || req.user?.role === 'admin';

    const responseRows = canViewFinancials
      ? rows
      : rows.map(({ cost, profit, marginPct, ...row }) => row);

    const responseTotals = canViewFinancials
      ? totals
      : { quantity: totals.quantity, revenue: totals.revenue };

    res.json({
      rows: responseRows,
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

    const items = await prisma.item.findMany({
      where: { isActive: true },
      include: { inventory: true },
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
          costPrice: Number(it.costPrice),
          sellingPrice: Number(it.sellingPrice),
          quantity: qty,
          lowStockThreshold: threshold,
          stockValueAtCost: round2(qty * Number(it.costPrice)),
          stockValueAtSelling: round2(qty * Number(it.sellingPrice)),
          status,
        };
      })
      .filter((r) => (filter === 'all' ? true : r.status === filter));

    const totals = rows.reduce(
      (acc, r) => ({
        itemCount: acc.itemCount + 1,
        quantity: acc.quantity + r.quantity,
        stockValueAtCost: round2(acc.stockValueAtCost + r.stockValueAtCost),
        stockValueAtSelling: round2(acc.stockValueAtSelling + r.stockValueAtSelling),
      }),
      { itemCount: 0, quantity: 0, stockValueAtCost: 0, stockValueAtSelling: 0 }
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
