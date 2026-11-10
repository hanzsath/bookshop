import {
  NextFunction,
  RequestHandler,
  Response,
  Router,
} from 'express';
import { z } from 'zod';
import ExcelJS from 'exceljs';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize, checkGlobalPermission } from '../../middleware/authorize.js';
import { hasCompanyPermission } from '../../lib/company-permissions.js';
import { validate } from '../../middleware/validate.js';

const router = Router();

type AsyncRouteHandler = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

function asyncHandler(handler: AsyncRouteHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(
      handler(req as AuthRequest, res, next)
    ).catch(next);
  };
}

router.use(authenticate);
router.use(authorize('exports:create'));

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, 'Invalid date');

const RangeObjectSchema = z.object({
  companyId: z.string().uuid(),
  from: dateSchema,
  to: dateSchema,
});

const RangeSchema = RangeObjectSchema.refine(
  (value) => value.from <= value.to,
  {
    message: 'End date must be on or after start date',
    path: ['to'],
  }
);

const EXPORT_COLUMNS = [
  'saleNumber',
  'completedAt',
  'studentNumber',
  'studentName',
  'itemNameEn',
  'itemNameSi',
  'quantity',
  'unitPrice',
  'lineTotal',
  'packingCharge',
  'subtotal',
  'grandTotal',
] as const;

const ColumnSchema = z.enum(EXPORT_COLUMNS);

const DownloadSchema = RangeObjectSchema.extend({
  columns: z.array(ColumnSchema).min(1).max(EXPORT_COLUMNS.length),
}).refine((value) => value.from <= value.to, {
  message: 'End date must be on or after start date',
  path: ['to'],
});

type ExportColumn = z.infer<typeof ColumnSchema>;

function parseRange(from: string, to: string) {
  return {
    fromDate: new Date(`${from}T00:00:00.000Z`),
    toDate: new Date(`${to}T23:59:59.999Z`),
  };
}

async function loadCompanySales(
  req: AuthRequest,
  companyId: string,
  from: string,
  to: string
) {
  const allowed = await hasCompanyPermission({
    userId: req.user!.id,
    role: req.user!.role,
    companyId,
    permission: 'students:view',
  });

  if (!allowed) {
    const error = new Error('You do not have permission to access this company');
    Object.assign(error, { status: 403 });
    throw error;
  }

  const company = await prisma.company.findFirst({
    where: { id: companyId, isActive: true },
    select: { id: true, code: true, name: true },
  });

  if (!company) {
    const error = new Error('Company not found or inactive');
    Object.assign(error, { status: 404 });
    throw error;
  }

  const canViewFinance = (await checkGlobalPermission(
    req.user!.id,
    req.user!.role,
    'finance:view',
  )).allowed;
  const { fromDate, toDate } = parseRange(from, to);

  const sales = await prisma.sale.findMany({
    where: {
      companyId,
      status: 'completed',
      completedAt: { gte: fromDate, lte: toDate },
    },
    select: {
      id: true,
      saleNumber: true,
      completedAt: true,
      student: {
        select: {
          studentNumber: true,
          fullName: true,
        },
      },
      items: {
        select: {
          quantity: true,
          item: {
            select: {
              nameEn: true,
              nameSi: true,
            },
          },
          ...(canViewFinance
            ? {
                unitPrice: true,
                lineTotal: true,
              }
            : {}),
        },
      },
      ...(canViewFinance
        ? {
            packingCharge: true,
            subtotal: true,
            grandTotal: true,
          }
        : {}),
    },
    orderBy: [
      { completedAt: 'asc' },
      { saleNumber: 'asc' },
    ],
  });

  return { company, sales, canViewFinance };
}

router.get(
  '/company-sales/preview',
  validate(RangeSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { companyId, from, to } = req.query as z.infer<typeof RangeSchema>;

    const result = await loadCompanySales(req, companyId, from, to);

    res.json({
      company: result.company,
      from,
      to,
      canViewFinance: result.canViewFinance,
      saleCount: result.sales.length,
      itemCount: result.sales.reduce(
        (total, sale) => total + sale.items.length,
        0
      ),
      sales: result.sales.map((sale) => ({
        id: sale.id,
        saleNumber: sale.saleNumber,
        completedAt: sale.completedAt,
        student: sale.student,
        items: sale.items.map((line) => ({
          quantity: line.quantity,
          itemNameEn: line.item.nameEn,
          itemNameSi: line.item.nameSi,
          ...(result.canViewFinance
            ? {
                unitPrice: Number((line as any).unitPrice),
                lineTotal: Number((line as any).lineTotal),
              }
            : {}),
        })),
        ...(result.canViewFinance
          ? {
              packingCharge: Number((sale as any).packingCharge),
              subtotal: Number((sale as any).subtotal),
              grandTotal: Number((sale as any).grandTotal),
            }
          : {}),
      })),
    });
  })
);

const COLUMN_LABELS: Record<ExportColumn, string> = {
  saleNumber: 'Sale Number',
  completedAt: 'Sale Date',
  studentNumber: 'Student Number',
  studentName: 'Student Name',
  itemNameEn: 'Item Name (English)',
  itemNameSi: 'Item Name (Sinhala)',
  quantity: 'Quantity',
  unitPrice: 'Unit Price',
  lineTotal: 'Item Total',
  packingCharge: 'Packing Charge',
  subtotal: 'Subtotal',
  grandTotal: 'Grand Total',
};

router.post(
  '/company-sales/download',
  validate(DownloadSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { companyId, from, to, columns } =
      req.body as z.infer<typeof DownloadSchema>;

    const uniqueColumns = [...new Set(columns)] as ExportColumn[];
    const result = await loadCompanySales(req, companyId, from, to);

    if (result.sales.length === 0) {
      return res.status(404).json({
        error: 'No completed sales found for this company and date range.',
      });
    }

    const availableColumns = uniqueColumns.filter((column) => {
      const financialColumns: ExportColumn[] = [
        'unitPrice',
        'lineTotal',
        'packingCharge',
        'subtotal',
        'grandTotal',
      ];

      return result.canViewFinance || !financialColumns.includes(column);
    });

    if (availableColumns.length === 0) {
      return res.status(400).json({
        error: 'Select at least one available export column.',
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Bookshop Management';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Company Sales');

    sheet.columns = availableColumns.map((column) => ({
      header: COLUMN_LABELS[column],
      key: column,
      width: column === 'itemNameSi' ? 25 : 20,
    }));

    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF245B49' },
    };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = {
      from: 'A1',
      to: `${sheet.getColumn(availableColumns.length).letter}1`,
    };

    for (const sale of result.sales) {
      sale.items.forEach((line, index) => {
        const firstLine = index === 0;
        const row: Record<string, string | number | Date | null> = {};

        for (const column of availableColumns) {
          switch (column) {
            case 'saleNumber':
              row[column] = firstLine ? sale.saleNumber : null;
              break;
            case 'completedAt':
              row[column] = firstLine && sale.completedAt
                ? sale.completedAt
                : null;
              break;
            case 'studentNumber':
              row[column] = firstLine ? sale.student.studentNumber : null;
              break;
            case 'studentName':
              row[column] = firstLine ? sale.student.fullName : null;
              break;
            case 'itemNameEn':
              row[column] = line.item.nameEn;
              break;
            case 'itemNameSi':
              row[column] = line.item.nameSi;
              break;
            case 'quantity':
              row[column] = line.quantity;
              break;
            case 'unitPrice':
              row[column] = result.canViewFinance
                ? Number((line as any).unitPrice)
                : null;
              break;
            case 'lineTotal':
              row[column] = result.canViewFinance
                ? Number((line as any).lineTotal)
                : null;
              break;
            case 'packingCharge':
              row[column] = firstLine && result.canViewFinance
                ? Number((sale as any).packingCharge)
                : null;
              break;
            case 'subtotal':
              row[column] = firstLine && result.canViewFinance
                ? Number((sale as any).subtotal)
                : null;
              break;
            case 'grandTotal':
              row[column] = firstLine && result.canViewFinance
                ? Number((sale as any).grandTotal)
                : null;
              break;
          }
        }

        sheet.addRow(row);
      });
    }

    for (const column of ['unitPrice', 'lineTotal', 'packingCharge', 'subtotal', 'grandTotal']) {
      const index = availableColumns.indexOf(column as ExportColumn);
      if (index >= 0) {
        sheet.getColumn(index + 1).numFmt = '"Rs" #,##0.00';
      }
    }

    const dateIndex = availableColumns.indexOf('completedAt');
    if (dateIndex >= 0) {
      sheet.getColumn(dateIndex + 1).numFmt = 'yyyy-mm-dd hh:mm';
    }

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const safeCompanyName = result.company.name.replace(/[^a-zA-Z0-9]+/g, '-');

    const filename =
      `${safeCompanyName}_Sales_${from}_to_${to}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`
    );
    res.setHeader('Content-Length', String(buffer.length));

    res.send(buffer);
  })
);

export default router;
