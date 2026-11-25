import type { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { getBusinessLogoForDocument } from '../settings/logo-routes.js';
import { renderStockAdditionPdf, stockAdditionFilename } from './stock-addition-pdf.js';
import { compareHandOverItemSku } from '../exports/hand-over-items.js';

export const STOCK_ADDITION_REPORT_MAX_ROWS = 20_000;

export type StockAdditionReportRow = {
  id: string;
  quantityDelta: number;
  createdAt: Date;
  createdBy: string | null;
  item: { id: string; sku: string; nameEn: string | null };
  creator: { displayName: string; username: string } | null;
};

export function stockAdditionWhere(): Prisma.StockMovementWhereInput {
  return {
    quantityDelta: { gt: 0 },
    reason: { in: ['opening_stock', 'purchase'] },
  };
}

export function orderStockAdditions(rows: readonly StockAdditionReportRow[]): StockAdditionReportRow[] {
  return [...rows].sort((left, right) =>
    compareHandOverItemSku(left.item, right.item) ||
    left.createdAt.getTime() - right.createdAt.getTime() ||
    left.id.localeCompare(right.id),
  );
}

export interface StockAdditionPdfDependencies {
  findRows: () => Promise<StockAdditionReportRow[]>;
  getBusinessInfo: () => Promise<Record<string, unknown>>;
  getLogo: typeof getBusinessLogoForDocument;
  render: typeof renderStockAdditionPdf;
  now: () => Date;
}

const defaultDependencies: StockAdditionPdfDependencies = {
  findRows: async () => {
    const movements = await prisma.stockMovement.findMany({
      where: stockAdditionWhere(),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: STOCK_ADDITION_REPORT_MAX_ROWS + 1,
      select: {
        id: true,
        quantityDelta: true,
        createdAt: true,
        createdBy: true,
        item: { select: { id: true, sku: true, nameEn: true } },
        creator: { select: { displayName: true, username: true } },
      },
    });
    return movements.map((movement) => ({
      id: movement.id,
      quantityDelta: movement.quantityDelta,
      createdAt: movement.createdAt,
      createdBy: movement.createdBy,
      item: movement.item,
      creator: movement.creator,
    }));
  },
  getBusinessInfo: async () => {
    const setting = await prisma.appSetting.findUnique({ where: { key: 'business_info' } });
    return setting?.value && typeof setting.value === 'object' && !Array.isArray(setting.value)
      ? setting.value as Record<string, unknown>
      : {};
  },
  getLogo: getBusinessLogoForDocument,
  render: renderStockAdditionPdf,
  now: () => new Date(),
};

function businessInfo(value: Record<string, unknown>) {
  const text = (key: string) => typeof value[key] === 'string' && (value[key] as string).trim()
    ? (value[key] as string).trim()
    : null;
  return {
    name: text('name') ?? 'Kumari Enterprise',
    tagline: text('tagline'),
    address: text('address'),
    phone: text('phone'),
    email: text('email'),
  };
}

export function createStockAdditionPdfHandler(
  dependencies: StockAdditionPdfDependencies = defaultDependencies,
): RequestHandler {
  return async (req, res, next) => {
    let stage = 'load-stock-additions';
    try {
      const fetched = await dependencies.findRows();
      if (fetched.length > STOCK_ADDITION_REPORT_MAX_ROWS) {
        throw Object.assign(new Error(`This report exceeds the supported limit of ${STOCK_ADDITION_REPORT_MAX_ROWS.toLocaleString()} stock additions. Narrow the report scope or contact an administrator.`), { status: 413 });
      }
      const rows = orderStockAdditions(fetched);
      stage = 'load-business-branding';
      const [storedBusiness, logo] = await Promise.all([dependencies.getBusinessInfo(), dependencies.getLogo()]);
      const business = businessInfo(storedBusiness);
      const generatedAt = dependencies.now();
      stage = 'generate-stock-addition-pdf';
      const pdf = await dependencies.render(rows, business, logo, generatedAt);
      const filename = stockAdditionFilename(generatedAt);
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      });
      res.status(200).send(pdf);
    } catch (error) {
      if (error && typeof error === 'object') {
        Object.assign(error, {
          diagnosticStage: stage,
          diagnosticRequestId: typeof req.get('x-request-id') === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(req.get('x-request-id')!)
            ? req.get('x-request-id')
            : undefined,
        });
      }
      next(error);
    }
  };
}
