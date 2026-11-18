import {
  NextFunction,
  RequestHandler,
  Response,
  Router,
} from 'express';
import { Prisma } from '@prisma/client';
import { createWriteStream, type WriteStream } from 'node:fs';
import { finished } from 'node:stream/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, checkGlobalPermission } from '../../middleware/authorize.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { validate } from '../../middleware/validate.js';
import { reportExportConcurrencyLimit } from '../../lib/request-concurrency.js';
import {
  createExportRow,
  DownloadSchema,
  ExportColumn,
  ExportRowSource,
  PreviewSchema,
  selectExportColumns,
} from './export-rules.js';

const router = Router();

type AsyncRouteHandler = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

function asyncHandler(handler: AsyncRouteHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req as AuthRequest, res, next)).catch(next);
  };
}

router.use(authenticate);
router.use(authorize('exports:create'));

const CompanyQuerySchema = z.object({ companyId: z.string().uuid() });
const PREVIEW_LIMIT = 20;
const EXPORT_PAGE_SIZE = 500;
const XLSX_MAX_DATA_ROWS = 1_048_575;

const COLUMN_LABELS: Record<ExportColumn, string> = {
  saleNumber: 'Sale Number',
  completedAt: 'Sale Date',
  studentNumber: 'Student Number',
  studentBarcode: 'Student Barcode Number',
  sku: 'SKU',
  itemNameEn: 'Item Name (English)',
  itemNameSi: 'Item Name (Sinhala)',
  quantity: 'Quantity',
  unitPrice: 'Unit Price',
  lineTotal: 'Item Total',
  packingCharge: 'Packing Charge',
  subtotal: 'Subtotal',
  grandTotal: 'Grand Total',
};

function httpError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

function parseRange(from: string, to: string) {
  return {
    fromDate: new Date(`${from}T00:00:00.000Z`),
    toDate: new Date(`${to}T23:59:59.999Z`),
  };
}

async function loadCompanyContext(req: AuthRequest, companyId: string) {
  const allowed = await hasCompanyPermission({
    userId: req.user!.id,
    role: req.user!.role,
    companyId,
    permission: 'students:view',
  });

  if (!allowed) {
    throw httpError('You do not have permission to access this company', 403);
  }

  const company = await prisma.company.findFirst({
    where: { id: companyId, isActive: true },
    select: { id: true, code: true, name: true },
  });

  if (!company) {
    throw httpError('Company not found or inactive', 404);
  }

  const financePermission = await checkGlobalPermission(
    req.user!.id,
    req.user!.role,
    'finance:view',
  );

  return { company, canViewFinance: financePermission.allowed };
}

async function validateSelectedItems(selectedItemIds: string[]) {
  const items = await prisma.item.findMany({
    where: {
      id: { in: selectedItemIds },
      isActive: true,
    },
    select: { id: true },
  });

  if (items.length !== selectedItemIds.length) {
    throw httpError('One or more selected items are invalid or inactive', 400);
  }
}

function buildSaleWhere(
  companyId: string,
  from: string,
  to: string,
  selectedItemIds: string[],
): Prisma.SaleWhereInput {
  const { fromDate, toDate } = parseRange(from, to);
  return {
    companyId,
    status: 'completed',
    completedAt: { gte: fromDate, lte: toDate },
    items: { some: { itemId: { in: selectedItemIds } } },
  };
}

function buildSaleItemWhere(
  companyId: string,
  from: string,
  to: string,
  selectedItemIds: string[],
): Prisma.SaleItemWhereInput {
  return {
    itemId: { in: selectedItemIds },
    sale: {
      is: buildSaleWhere(companyId, from, to, selectedItemIds),
    },
  };
}

function buildSaleItemSelect(
  columns: ExportColumn[],
  canViewFinance: boolean,
){
  const includeFinance = (column: ExportColumn) =>
    canViewFinance && columns.includes(column);

  const select = {
    id: true,
    quantity: true,
    item: {
      select: {
        sku: true,
        nameEn: true,
        nameSi: true,
      },
    },
    sale: {
      select: {
        id: true,
        saleNumber: true,
        completedAt: true,
        student: {
          select: {
            studentNumber: true,
            barcode: true,
          },
        },
        ...(includeFinance('packingCharge') ? { packingCharge: true } : {}),
        ...(includeFinance('subtotal') ? { subtotal: true } : {}),
        ...(includeFinance('grandTotal') ? { grandTotal: true } : {}),
      },
    },
    ...(includeFinance('unitPrice') ? { unitPrice: true } : {}),
    ...(includeFinance('lineTotal') ? { lineTotal: true } : {}),
  } satisfies Prisma.SaleItemSelect;

  return select;
}

function toExportSource(
  line: Prisma.SaleItemGetPayload<{
    select: ReturnType<typeof buildSaleItemSelect>;
  }>,
): ExportRowSource {
  const sale = line.sale;
  const source: ExportRowSource = {
    saleNumber: sale.saleNumber,
    completedAt: sale.completedAt,
    studentNumber: sale.student.studentNumber,
    studentBarcode: sale.student.barcode,
    sku: line.item.sku,
    itemNameEn: line.item.nameEn,
    itemNameSi: line.item.nameSi,
    quantity: line.quantity,
  };

  if ('unitPrice' in line) source.unitPrice = Number(line.unitPrice);
  if ('lineTotal' in line) source.lineTotal = Number(line.lineTotal);
  if ('packingCharge' in sale) source.packingCharge = Number(sale.packingCharge);
  if ('subtotal' in sale) source.subtotal = Number(sale.subtotal);
  if ('grandTotal' in sale) source.grandTotal = Number(sale.grandTotal);

  return source;
}

function orderedLineItems() {
  return [
    { sale: { completedAt: 'asc' as const } },
    { sale: { saleNumber: 'asc' as const } },
    { id: 'asc' as const },
  ];
}

router.get(
  '/company-sales/options',
  validate(CompanyQuerySchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { companyId } = req.query as z.infer<typeof CompanyQuerySchema>;
    const context = await loadCompanyContext(req, companyId);
    const items = await prisma.item.findMany({
      where: { isActive: true },
      select: { id: true, sku: true, nameEn: true, nameSi: true },
      orderBy: [{ nameEn: 'asc' }, { sku: 'asc' }],
    });

    res.json({
      company: context.company,
      canViewFinance: context.canViewFinance,
      items,
    });
  }),
);

router.post(
  '/company-sales/preview',
  validate(PreviewSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as z.infer<typeof PreviewSchema>;
    const context = await loadCompanyContext(req, input.companyId);
    const columns = selectExportColumns(input.columns, context.canViewFinance);
    await validateSelectedItems(input.selectedItemIds);

    const saleWhere = buildSaleWhere(
      input.companyId,
      input.from,
      input.to,
      input.selectedItemIds,
    );
    const itemWhere = buildSaleItemWhere(
      input.companyId,
      input.from,
      input.to,
      input.selectedItemIds,
    );
    const select = buildSaleItemSelect(columns, context.canViewFinance);
    const [saleCount, itemCount, lines] = await Promise.all([
      prisma.sale.count({ where: saleWhere }),
      prisma.saleItem.count({ where: itemWhere }),
      prisma.saleItem.findMany({
        where: itemWhere,
        select,
        orderBy: orderedLineItems(),
        skip: input.offset,
        take: PREVIEW_LIMIT,
      }),
    ]);

    let lastSaleId: string | null = null;
    const rows = lines.map((line) => {
      const firstLineOfSale = line.sale.id !== lastSaleId;
      lastSaleId = line.sale.id;
      return {
        id: line.id,
        ...createExportRow(
          toExportSource(line),
          columns,
          firstLineOfSale,
        ),
      };
    });

    res.json({
      company: context.company,
      from: input.from,
      to: input.to,
      canViewFinance: context.canViewFinance,
      saleCount,
      itemCount,
      selectedItemCount: input.selectedItemIds.length,
      offset: input.offset,
      limit: PREVIEW_LIMIT,
      rows,
      hasMore: input.offset + rows.length < itemCount,
    });
  }),
);

router.post(
  '/company-sales/download',
  reportExportConcurrencyLimit,
  validate(DownloadSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as z.infer<typeof DownloadSchema>;
    const context = await loadCompanyContext(req, input.companyId);
    const columns = selectExportColumns(input.columns, context.canViewFinance);
    await validateSelectedItems(input.selectedItemIds);

    const where = buildSaleItemWhere(input.companyId, input.from, input.to, input.selectedItemIds);
    const select = buildSaleItemSelect(columns, context.canViewFinance);
    const directory = await mkdtemp(join(tmpdir(), 'bookshop-export-'));
    const file = join(directory, 'sales.xlsx');
    let output: WriteStream | undefined;
    let outputError: Error | undefined;

    try {
      const written = await prisma.$transaction(async (tx) => {
        let lines = await tx.saleItem.findMany({
          where, select, orderBy: orderedLineItems(), take: EXPORT_PAGE_SIZE,
        });
        if (lines.length === 0) return false;

        output = createWriteStream(file, { flags: 'wx', mode: 0o600 });
        output.on('error', (error) => { outputError = error; });
        const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
          stream: output,
          useStyles: true,
          useSharedStrings: false,
        });
        workbook.creator = 'Bookshop Management';
        workbook.created = new Date();

        const sheet = workbook.addWorksheet('Company Sales', { views: [{ state: 'frozen', ySplit: 1 }] });
        sheet.columns = columns.map((column) => ({
          header: COLUMN_LABELS[column],
          key: column,
          width: column === 'itemNameSi' ? 25 : column === 'itemNameEn' ? 28 : 20,
        }));

        sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
        sheet.getRow(1).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF245B49' },
        };
        sheet.autoFilter = {
          from: 'A1',
          to: `${sheet.getColumn(columns.length).letter}1`,
        };

        for (const column of [
          'unitPrice',
          'lineTotal',
          'packingCharge',
          'subtotal',
          'grandTotal',
        ] as const) {
          const index = columns.indexOf(column);
          if (index >= 0) sheet.getColumn(index + 1).numFmt = '"Rs" #,##0.00';
        }

        const dateIndex = columns.indexOf('completedAt');
        if (dateIndex >= 0) {
          sheet.getColumn(dateIndex + 1).numFmt = 'yyyy-mm-dd hh:mm';
        }

        let lastSaleId: string | null = null;
        let exportedRows = 0;
        while (lines.length > 0) {
          if (outputError) throw outputError;
          exportedRows += lines.length;
          if (exportedRows > XLSX_MAX_DATA_ROWS) {
            throw httpError('This export exceeds the Excel worksheet row limit. Select a shorter date range.', 400);
          }
          for (const line of lines) {
            const firstLineOfSale = line.sale.id !== lastSaleId;
            lastSaleId = line.sale.id;
            sheet.addRow(createExportRow(toExportSource(line), columns, firstLineOfSale)).commit();
          }
          if (lines.length < EXPORT_PAGE_SIZE) break;
          lines = await tx.saleItem.findMany({
            where, select, orderBy: orderedLineItems(), take: EXPORT_PAGE_SIZE,
            cursor: { id: lines[lines.length - 1].id },
            skip: 1,
          });
        }

        if (outputError) throw outputError;
        sheet.commit();
        await workbook.commit();
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });

      if (!written) {
        return res.status(404).json({
          error: 'No matching sales were found for the selected items and date range.',
        });
      }

      const safeCompanyName = context.company.name.replace(/[^a-zA-Z0-9]+/g, '-');
      const filename = `${safeCompanyName || context.company.code}_Sales_${input.from}_to_${input.to}.xlsx`;
      await new Promise<void>((resolve, reject) => {
        res.download(file, filename, (error) => error ? reject(error) : resolve());
      });
    } finally {
      if (output) {
        output.destroy();
        await finished(output).catch(() => undefined);
      }
      await rm(directory, { recursive: true, force: true });
    }
  }),
);

export default router;
