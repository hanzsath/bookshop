import { z } from 'zod';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';

export const ITEM_PDF_COLUMNS = [
  'sku',
  'item',
  'cost',
  'market',
  'selling',
  'availableStock',
  'studentBilling',
  'status',
] as const;

export const ItemPdfExportSchema = z.object({
  columns: z.array(z.enum(ITEM_PDF_COLUMNS)).min(1).max(ITEM_PDF_COLUMNS.length)
    .refine((columns) => new Set(columns).size === columns.length, 'Columns must not repeat'),
  scope: z.enum(['all', 'matching']),
  q: OptionalSearchTextSchema,
  status: z.enum(['active', 'inactive', 'all']),
  billing: z.enum(['all', 'enabled', 'disabled']),
  stock: z.enum(['all', 'low', 'out']),
  orientation: z.enum(['landscape', 'portrait']),
  includeCompanyHeader: z.boolean(),
  includeGeneratedAt: z.boolean(),
}).strict();

export type ItemPdfExportOptions = z.infer<typeof ItemPdfExportSchema>;

export function buildItemPdfWhere(options: ItemPdfExportOptions) {
  if (options.scope === 'all') return {};

  const query = options.q?.trim();
  const clauses: Record<string, unknown>[] = [];

  if (query) {
    clauses.push({
      OR: [
        { sku: { contains: query, mode: 'insensitive' } },
        { nameEn: { contains: query, mode: 'insensitive' } },
        { nameSi: { contains: query, mode: 'insensitive' } },
      ],
    });
  }
  if (options.status !== 'all') clauses.push({ isActive: options.status === 'active' });
  if (options.billing !== 'all') {
    clauses.push({ studentBillingEnabled: options.billing === 'enabled' });
  }
  if (options.stock === 'out') {
    clauses.push({
      OR: [
        { inventory: { is: null } },
        { inventory: { is: { quantity: { lte: 0 } } } },
      ],
    });
  } else if (options.stock === 'low') {
    clauses.push({
      inventory: {
        is: {
          quantity: { gt: 0 },
        },
      },
    });
  }

  return clauses.length ? { AND: clauses } : {};
}
