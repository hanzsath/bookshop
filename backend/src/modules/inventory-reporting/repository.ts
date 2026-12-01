import { Prisma, type PrismaClient } from '@prisma/client';
import { ADDITION_EVENT_LIMIT, type AdditionRow, type CompanyRow, type InvoiceRow, type ItemRow, type MovementRow, type SnapshotData } from './types.js';

type Tx = Prisma.TransactionClient;
type ScalarRow = { item_id: string; reason: string; reference_kind: string; quantity: string; positive_quantity: string; negative_quantity: string; records: number };
type StudentRow = { item_id: string; company_code: string; quantity: string };
type OtherRow = { item_id: string; quantity: string };
export interface ReportingTransactionVerification {
  database: string;
  postgresVersion: string;
  transactionReadOnly: string;
  transactionIsolation: string;
  timezone: string;
}
const int = (value: number | bigint | string): number => {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error('Inventory report quantity is outside the safe integer range');
  return n;
};

export async function readSnapshot(tx: Tx, includeAdditionEvents: boolean, includeValuation: boolean, onTransactionVerified?: (verification: ReportingTransactionVerification) => void): Promise<SnapshotData> {
  // This must be the first statement issued in the interactive transaction.
  await tx.$executeRaw(Prisma.sql`SET TRANSACTION READ ONLY`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout = '30s'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL lock_timeout = '3s'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL TIME ZONE 'Asia/Colombo'`);
  const safetyRows = await tx.$queryRaw<Array<{ database: string; postgres_version: string; transaction_read_only: string; transaction_isolation: string; timezone: string }>>(Prisma.sql`
    SELECT current_database() AS database, version() AS postgres_version,
           current_setting('transaction_read_only') AS transaction_read_only,
           current_setting('transaction_isolation') AS transaction_isolation,
           current_setting('TimeZone') AS timezone
  `);
  const safety = safetyRows[0];
  if (safety?.transaction_read_only !== 'on' || safety.transaction_isolation !== 'repeatable read' || safety.timezone !== 'Asia/Colombo') {
    throw new Error('Inventory reporting transaction safety configuration was not established');
  }
  const verification = { database: safety.database, postgresVersion: safety.postgres_version, transactionReadOnly: safety.transaction_read_only, transactionIsolation: safety.transaction_isolation, timezone: safety.timezone };
  onTransactionVerified?.(verification);
  const timeRows = await tx.$queryRaw<Array<{ snapshot_at: Date }>>(Prisma.sql`SELECT transaction_timestamp() AS snapshot_at`);

  const [rawItems, companies, movementRows, studentRows, otherRows, additionCount, alertRows] = await Promise.all([
    tx.item.findMany({ select: { id: true, sku: true, nameEn: true, nameSi: true, isActive: true, ...(includeValuation ? { costPrice: true } : {}), inventory: { select: { itemId: true, quantity: true, lowStockThreshold: true } } }, orderBy: [{ sku: 'asc' }, { id: 'asc' }] }),
    tx.company.findMany({ select: { id: true, code: true, name: true, isActive: true }, orderBy: [{ code: 'asc' }, { id: 'asc' }] }),
    tx.$queryRaw<ScalarRow[]>(Prisma.sql`
      SELECT sm.item_id, sm.reason,
        CASE WHEN s.id IS NOT NULL AND oi.id IS NOT NULL THEN 'ambiguous' WHEN s.id IS NOT NULL THEN 'student' WHEN oi.id IS NOT NULL THEN 'other'
             WHEN sm.reference_id IS NOT NULL THEN 'unmatched' ELSE 'none' END AS reference_kind,
        SUM(sm.quantity_delta)::text AS quantity,
        SUM(CASE WHEN sm.quantity_delta > 0 THEN sm.quantity_delta ELSE 0 END)::text AS positive_quantity,
        SUM(CASE WHEN sm.quantity_delta < 0 THEN sm.quantity_delta ELSE 0 END)::text AS negative_quantity,
        COUNT(*)::int AS records
      FROM public.stock_movements sm
      LEFT JOIN LATERAL (SELECT id FROM public.sales WHERE id = sm.reference_id LIMIT 1) s ON TRUE
      LEFT JOIN LATERAL (SELECT id FROM public.other_invoices WHERE id = sm.reference_id LIMIT 1) oi ON TRUE
      GROUP BY sm.item_id, sm.reason,
        CASE WHEN s.id IS NOT NULL AND oi.id IS NOT NULL THEN 'ambiguous' WHEN s.id IS NOT NULL THEN 'student' WHEN oi.id IS NOT NULL THEN 'other'
             WHEN sm.reference_id IS NOT NULL THEN 'unmatched' ELSE 'none' END
    `),
    tx.$queryRaw<StudentRow[]>(Prisma.sql`
      SELECT si.item_id, c.code AS company_code, SUM(si.quantity)::text AS quantity
      FROM public.sale_items si
      JOIN public.sales s ON s.id = si.sale_id
      JOIN public.companies c ON c.id = s.company_id
      WHERE s.status = 'completed'
      GROUP BY si.item_id, c.code
    `),
    tx.$queryRaw<OtherRow[]>(Prisma.sql`
      SELECT oii.item_id, SUM(oii.quantity)::text AS quantity
      FROM public.other_invoice_items oii
      JOIN public.other_invoices oi ON oi.id = oii.invoice_id
      WHERE oi.status = 'completed'
      GROUP BY oii.item_id
    `),
    includeAdditionEvents ? tx.stockMovement.count({ where: { reason: { in: ['opening_stock', 'purchase'] }, quantityDelta: { gt: 0 } } }) : Promise.resolve(0),
    tx.stockAlert.groupBy({ by: ['itemId'], where: { resolvedAt: null }, _count: { _all: true } }),
  ]);
  // Count is checked before loading event details. A caller must receive an explicit 413, never a truncated history.
  if (includeAdditionEvents && additionCount > ADDITION_EVENT_LIMIT) {
    const error = new Error('All-time addition history exceeds the documented response limit') as Error & { status: number; code: string };
    error.status = 413; error.code = 'ADDITION_HISTORY_TOO_LARGE'; throw error;
  }
  const eventRows = includeAdditionEvents ? await tx.stockMovement.findMany({
    where: { reason: { in: ['opening_stock', 'purchase'] }, quantityDelta: { gt: 0 } },
    select: { id: true, itemId: true, reason: true, quantityDelta: true, createdAt: true, creator: { select: { displayName: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  }) : [];

  const items: ItemRow[] = rawItems.map((i) => ({ id: i.id, sku: i.sku, nameEn: i.nameEn, nameSi: i.nameSi, isActive: i.isActive, costPrice: includeValuation ? i.costPrice?.toFixed(2) ?? null : null, inventoryExists: Boolean(i.inventory), quantity: i.inventory?.quantity ?? null, threshold: i.inventory?.lowStockThreshold ?? null }));
  const movementData: MovementRow[] = movementRows.map((r) => ({ itemId: r.item_id, reason: r.reason, quantity: int(r.quantity), positiveQuantity: int(r.positive_quantity), negativeQuantity: int(r.negative_quantity), count: r.records, referenceKind: r.reference_kind as MovementRow['referenceKind'] }));
  const invoices: InvoiceRow[] = [
    ...studentRows.map((r) => ({ itemId: r.item_id, companyCode: r.company_code, quantity: int(r.quantity), invoiceType: 'student' as const })),
    ...otherRows.map((r) => ({ itemId: r.item_id, companyCode: null, quantity: int(r.quantity), invoiceType: 'other' as const })),
  ];
  const additions: AdditionRow[] = eventRows.map((r) => ({ id: r.id, itemId: r.itemId, reason: r.reason, quantity: r.quantityDelta, createdAt: r.createdAt.toISOString(), actorDisplay: r.creator?.displayName ?? null }));
  return { snapshotAt: (timeRows[0]?.snapshot_at ?? new Date()).toISOString(), items, companies: companies as CompanyRow[], movements: movementData, invoices, additions, additionEventCount: additionCount, alerts: alertRows.map((r) => ({ itemId: r.itemId, unresolvedCount: r._count._all })) };
}
export type ReportingClient = Pick<PrismaClient, '$transaction'>;
