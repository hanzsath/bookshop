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
import {
  assertStudentMatrixFinancialAccess,
  studentMatrixItemIdsQuery,
  studentMatrixItemLabel,
  studentMatrixSaleIdsQuery,
  studentMatrixSaleWhere,
  studentMatrixRowValues,
  StudentMatrixInput,
  StudentMatrixItem,
  StudentMatrixPreviewSchema,
  StudentMatrixSale,
  StudentMatrixSelectionSchema,
  STUDENT_MATRIX_MAX_ITEMS,
  STUDENT_MATRIX_MAX_SALES,
  STUDENT_MATRIX_PAGE_SIZE,
  STUDENT_MATRIX_PREVIEW_SIZE,
} from './student-matrix.js';
import {
  addStudentMatrixSheetRow,
  configureStudentMatrixSheet,
} from './student-matrix-workbook.js';
import {
  assertHandOverSize,
  assertHandOverFinancialAccess,
  buildHandOverReport,
  HandOverInputSchema,
  handOverFilename,
  handOverQuantityQuery,
  handOverSalesCountQuery,
  handOverStudentQuery,
  HAND_OVER_MAX_ITEMS,
  HAND_OVER_MAX_SALES,
  HAND_OVER_MAX_STUDENTS,
  HAND_OVER_PREVIEW_ROWS,
} from './hand-over-items.js';
import {
  addHandOverDataRow,
  addHandOverTotalRow,
  configureHandOverWorksheet,
} from './hand-over-items-workbook.js';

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

async function loadHandOverReport(client: Prisma.TransactionClient, input: z.infer<typeof HandOverInputSchema>) {
  const [saleCount] = await client.$queryRaw<Array<{ count: number }>>(handOverSalesCountQuery(input.companyId));
  if (saleCount.count > HAND_OVER_MAX_SALES) {
    throw httpError(`This report exceeds the supported limit of ${HAND_OVER_MAX_SALES.toLocaleString()} completed sales. Contact an administrator for an alternative export workflow.`, 413);
  }
  const [studentSources, quantitySources, items] = await Promise.all([
    client.$queryRaw<Array<{
      id: string; studentNumber: string; barcode: string | null; amountWithPacking: string;
    }>>(handOverStudentQuery(input.companyId)),
    client.$queryRaw<Array<{ studentId: string; itemId: string; quantity: bigint }>>(
      handOverQuantityQuery(input.companyId, input.selectedItemIds),
    ),
    client.item.findMany({
      where: { id: { in: input.selectedItemIds }, isActive: true },
      select: { id: true, sku: true, nameEn: true, nameSi: true },
    }),
  ]);

  if (studentSources.length > HAND_OVER_MAX_STUDENTS) {
    throw httpError(`This report exceeds the supported limit of ${HAND_OVER_MAX_STUDENTS.toLocaleString()} students.`, 413);
  }
  if (items.length !== input.selectedItemIds.length) {
    throw httpError('One or more selected items are invalid or inactive.', 400);
  }
  assertHandOverSize(studentSources.length, items.length);

  const amountRows = studentSources.map((student) => ({
    ...student,
    amountWithPacking: Number(student.amountWithPacking),
  }));
  if (amountRows.some(({ amountWithPacking }) =>
    !Number.isFinite(amountWithPacking) || !Number.isSafeInteger(Math.round(amountWithPacking * 100)))) {
    throw httpError('A saved bill amount cannot be represented safely in the report.', 413);
  }
  const orderedItems = input.selectedItemIds.map((id) => items.find((item) => item.id === id)!);
  return buildHandOverReport({
    students: amountRows,
    items: orderedItems.map((item) => ({ ...item, nameSi: item.nameSi || null })),
    quantities: quantitySources,
  });
}

function businessNameFromSetting(value: unknown): string {
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string' && value.name.trim()) {
    return value.name.trim().slice(0, 120);
  }
  return 'KUMARI ENTERPRISE';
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
    skuSnapshot: true,
    item: {
      select: {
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
    sku: line.skuSnapshot,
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

async function loadStudentMatrixItems(
  client: Prisma.TransactionClient,
  input: StudentMatrixInput,
): Promise<StudentMatrixItem[]> {
  const itemIds = await client.$queryRaw<Array<{ itemId: string }>>(
    studentMatrixItemIdsQuery(input),
  );
  if (itemIds.length > STUDENT_MATRIX_MAX_ITEMS) {
    throw httpError(
      `This matrix contains more than ${STUDENT_MATRIX_MAX_ITEMS} distinct items. Narrow the report or reduce the selected items.`,
      400,
    );
  }
  const records = await client.item.findMany({
    where: { id: { in: itemIds.map(({ itemId }) => itemId) } },
    select: { id: true, nameEn: true, nameSi: true },
  });
  return records
    .map((item) => ({ ...item, nameSi: item.nameSi || null }))
    .sort((left, right) =>
      left.nameEn.localeCompare(right.nameEn) || left.id.localeCompare(right.id),
    );
}

async function loadStudentMatrixPage(
  client: Prisma.TransactionClient,
  input: StudentMatrixInput,
  offset: number,
  limit: number,
): Promise<StudentMatrixSale[]> {
  const orderedIds = await client.$queryRaw<Array<{ id: string }>>(
    studentMatrixSaleIdsQuery(input, limit, offset),
  );
  if (orderedIds.length === 0) return [];
  const records = await client.sale.findMany({
    where: { id: { in: orderedIds.map(({ id }) => id) } },
    select: {
      id: true,
      saleNumber: true,
      completedAt: true,
      grandTotal: true,
      student: { select: { studentNumber: true, barcode: true } },
      items: {
        where: { itemId: { in: input.selectedItemIds } },
        select: { itemId: true, quantity: true },
      },
    },
  });
  const recordsById = new Map(records.map((sale) => [sale.id, sale]));
  const sales = orderedIds.flatMap(({ id }) => {
    const sale = recordsById.get(id);
    return sale ? [{
      id: sale.id,
      studentNumber: sale.student.studentNumber,
      studentBarcode: sale.student.barcode,
      saleNumber: sale.saleNumber,
      saleDate: sale.completedAt,
      totalPrice: Number(sale.grandTotal),
      items: sale.items,
    }] : [];
  });
  // The SQL page is globally ordered before LIMIT/OFFSET. Restoring ID order
  // here keeps the nested sale relations aligned without re-sorting a batch.
  return sales;
}

router.get(
  '/hand-over-items/options',
  validate(CompanyQuerySchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const { companyId } = req.query as z.infer<typeof CompanyQuerySchema>;
    const context = await loadCompanyContext(req, companyId);
    const items = await prisma.item.findMany({
      where: { isActive: true },
      select: { id: true, sku: true, nameEn: true, nameSi: true },
      orderBy: [{ nameEn: 'asc' }, { sku: 'asc' }, { id: 'asc' }],
    });
    res.json({ company: context.company, canViewFinance: context.canViewFinance, maxSelectedItems: HAND_OVER_MAX_ITEMS, items });
  }),
);

router.post(
  '/hand-over-items/preview',
  validate(HandOverInputSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as z.infer<typeof HandOverInputSchema>;
    const context = await loadCompanyContext(req, input.companyId);
    assertHandOverFinancialAccess(context.canViewFinance);
    const report = await prisma.$transaction(
      (tx) => loadHandOverReport(tx, input),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60_000 },
    );
    const rows = report.rows.slice(0, HAND_OVER_PREVIEW_ROWS).map((row) => ({
      ...row,
      displayQuantities: Object.fromEntries(report.items.map(({ id }) => [id, row.quantities[id] === 0 ? '—' : row.quantities[id]])),
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      company: context.company,
      items: report.items.map((item) => ({ id: item.id, label: input.language === 'si' ? item.nameSi?.trim() || item.nameEn : item.nameEn })),
      rows,
      totalRow: [
        'TOTAL',
        `${report.totals.studentCount} Students`,
        null,
        ...report.items.map(({ id }) => report.totals.quantities[id] ?? 0),
      ],
      totals: report.totals,
      rowCount: report.rows.length,
      previewLimit: HAND_OVER_PREVIEW_ROWS,
      hasMore: report.rows.length > HAND_OVER_PREVIEW_ROWS,
    });
  }),
);

router.post(
  '/hand-over-items/download',
  reportExportConcurrencyLimit,
  validate(HandOverInputSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as z.infer<typeof HandOverInputSchema>;
    const context = await loadCompanyContext(req, input.companyId);
    assertHandOverFinancialAccess(context.canViewFinance);
    res.setHeader('Cache-Control', 'no-store, private');

    const directory = await mkdtemp(join(tmpdir(), 'bookshop-hand-over-'));
    const file = join(directory, 'hand-over-items.xlsx');
    let output: WriteStream | undefined;
    let outputError: Error | undefined;
    try {
      const generatedAt = new Date();
      await prisma.$transaction(async (tx) => {
        const report = await loadHandOverReport(tx, input);
        const business = await tx.appSetting.findUnique({ where: { key: 'business_info' }, select: { value: true } });
        output = createWriteStream(file, { flags: 'wx', mode: 0o600 });
        output.on('error', (error) => { outputError = error; });
        const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
          stream: output,
          useStyles: true,
          useSharedStrings: false,
        });
        workbook.creator = 'Bookshop Management';
        workbook.created = generatedAt;
        const sheet = workbook.addWorksheet('Hand Over Items', {
          views: [{ state: 'frozen', ySplit: 5, xSplit: 3 }],
        });
        const { headerRowNumber, lastColumn } = configureHandOverWorksheet(
          sheet as unknown as ExcelJS.Worksheet,
          input,
          report,
          businessNameFromSetting(business?.value),
          context.company.name,
        );
        sheet.autoFilter = {
          from: { row: headerRowNumber, column: 1 },
          to: { row: headerRowNumber + Math.max(0, report.rows.length), column: lastColumn },
        };
        report.rows.forEach((row, index) => {
          if (outputError) throw outputError;
          addHandOverDataRow(sheet as unknown as ExcelJS.Worksheet, row, report.items, index);
        });
        addHandOverTotalRow(sheet as unknown as ExcelJS.Worksheet, report);
        if (outputError) throw outputError;
        sheet.commit();
        await workbook.commit();
        if (outputError) throw outputError;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });

      const filename = handOverFilename(context.company.name, generatedAt);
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
  '/company-sales/student-matrix/preview',
  validate(StudentMatrixPreviewSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as z.infer<typeof StudentMatrixPreviewSchema>;
    const context = await loadCompanyContext(req, input.companyId);
    assertStudentMatrixFinancialAccess(context.canViewFinance);
    await validateSelectedItems(input.selectedItemIds);

    const where = studentMatrixSaleWhere(input);
    const [saleCount, items] = await Promise.all([
      prisma.sale.count({ where }),
      loadStudentMatrixItems(prisma, input),
    ]);
    if (saleCount > STUDENT_MATRIX_MAX_SALES) {
      throw httpError(
        `This matrix exceeds the supported limit of ${STUDENT_MATRIX_MAX_SALES.toLocaleString()} sales. Select a shorter date range or fewer items.`,
        400,
      );
    }
    const page = await loadStudentMatrixPage(
      prisma,
      input,
      input.offset,
      STUDENT_MATRIX_PREVIEW_SIZE,
    );
    const itemIds = items.map(({ id }) => id);
    const rows = page.map((sale) => {
      const values = studentMatrixRowValues(sale, itemIds);
      return {
        id: sale.id,
        studentNumber: sale.studentNumber,
        studentBarcode: sale.studentBarcode,
        quantities: Object.fromEntries(
          items.map((item, index) => [item.id, values[index + 2]]),
        ),
        totalPrice: sale.totalPrice,
        saleNumber: sale.saleNumber,
        saleDate: sale.saleDate,
      };
    });

    res.json({
      company: context.company,
      from: input.from,
      to: input.to,
      saleCount,
      itemCount: items.length,
      items: items.map((item) => ({ id: item.id, label: studentMatrixItemLabel(item) })),
      rows,
      offset: input.offset,
      limit: STUDENT_MATRIX_PREVIEW_SIZE,
      hasMore: input.offset + rows.length < saleCount,
    });
  }),
);

router.post(
  '/company-sales/student-matrix/download',
  reportExportConcurrencyLimit,
  validate(StudentMatrixSelectionSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const input = req.body as StudentMatrixInput;
    const context = await loadCompanyContext(req, input.companyId);
    assertStudentMatrixFinancialAccess(context.canViewFinance);
    await validateSelectedItems(input.selectedItemIds);

    const directory = await mkdtemp(join(tmpdir(), 'bookshop-student-matrix-'));
    const file = join(directory, 'student-matrix.xlsx');
    let output: WriteStream | undefined;
    let outputError: Error | undefined;
    try {
      const result = await prisma.$transaction(async (tx) => {
        const [saleCount, items] = await Promise.all([
          tx.sale.count({ where: studentMatrixSaleWhere(input) }),
          loadStudentMatrixItems(tx, input),
        ]);
        if (saleCount === 0) return { written: false as const };
        if (saleCount > STUDENT_MATRIX_MAX_SALES) {
          throw httpError(
            `This matrix exceeds the supported limit of ${STUDENT_MATRIX_MAX_SALES.toLocaleString()} sales. Select a shorter date range or fewer items.`,
            400,
          );
        }

        output = createWriteStream(file, { flags: 'wx', mode: 0o600 });
        output.on('error', (error) => { outputError = error; });
        const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
          stream: output,
          useStyles: true,
          useSharedStrings: false,
        });
        workbook.creator = 'Bookshop Management';
        workbook.created = new Date();
        const sheet = workbook.addWorksheet('Student Item Matrix', {
          views: [{ state: 'frozen', ySplit: 4 }],
        });
        configureStudentMatrixSheet(sheet as unknown as ExcelJS.Worksheet, context.company, input, items);

        let offset = 0;
        let dataRow = 0;
        while (offset < saleCount) {
          if (outputError) throw outputError;
          const sales = await loadStudentMatrixPage(
            tx,
            input,
            offset,
            STUDENT_MATRIX_PAGE_SIZE,
          );
          if (sales.length === 0) break;
          for (const sale of sales) {
            if (outputError) throw outputError;
            addStudentMatrixSheetRow(sheet as unknown as ExcelJS.Worksheet, sale, items, dataRow);
            dataRow += 1;
          }
          offset += sales.length;
        }

        if (dataRow !== saleCount) {
          throw httpError('The report data changed while the matrix was being prepared. Retry the export.', 409);
        }
        if (outputError) throw outputError;
        sheet.commit();
        await workbook.commit();
        return { written: true as const };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });

      if (!result.written) {
        return res.status(404).json({
          error: 'No completed sales matched the selected items and date range.',
        });
      }
      const safeCompanyName = context.company.name.replace(/[^a-zA-Z0-9]+/g, '-');
      const filename = `${safeCompanyName || context.company.code}_Student_Item_Matrix_${input.from}_to_${input.to}.xlsx`;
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
