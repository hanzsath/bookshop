import { z } from 'zod';
import { MAX_PAGINATION_OFFSET } from '../../lib/pagination.js';
import { OptionalSearchTextSchema } from '../../lib/query-bounds.js';

export const AuditQuerySchema = z.object({
  q: OptionalSearchTextSchema,
  action: z.string().max(100).optional(),
  userId: z.string().uuid().optional(),
  entityType: z.string().max(100).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(MAX_PAGINATION_OFFSET).default(0),
});
