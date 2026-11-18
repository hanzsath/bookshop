import { z } from 'zod';

export const MAX_PAGINATION_OFFSET = 1_000_000;

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(MAX_PAGINATION_OFFSET).default(0),
});
