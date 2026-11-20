import { z } from 'zod';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';
import { MAX_PAGINATION_OFFSET } from '../../lib/pagination.js';

export const ItemListQuerySchema = z.object({
  q: OptionalSearchTextSchema,
  includeInactive: z.string().optional(),
  studentBillingOnly: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(MAX_PAGINATION_OFFSET).optional(),
}).passthrough();

export function buildItemListWhere(query: {
  q?: string;
  includeInactive?: string;
  studentBillingOnly?: 'true' | 'false';
}) {
  const search = query.q?.trim();
  return {
    ...(query.includeInactive === 'true' ? {} : { isActive: true }),
    ...(query.studentBillingOnly === 'true' ? { studentBillingEnabled: true } : {}),
    ...(search
      ? {
          OR: [
            { sku: { contains: search, mode: 'insensitive' as const } },
            { nameEn: { contains: search, mode: 'insensitive' as const } },
            { nameSi: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };
}
