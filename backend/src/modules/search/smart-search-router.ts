import { Router, type Request, type RequestHandler, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import type { SmartSearchRequest, SmartSearchResponse } from './smart-search-service.js';
import { SmartSearchServiceError } from './smart-search-service.js';
import type { AuthRequest } from '../../middleware/authenticate.js';
import { SmartSearchDetailError, type SaleDetailRequest, type StudentDetailRequest } from './smart-search-detail-service.js';

const MAX_PAGE = 1000;
export const SmartSearchQuerySchema = z.object({
  q: z.string().min(1).max(512),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  groupId: z.string().min(1).max(200).optional(),
  memberPage: z.coerce.number().int().min(1).max(MAX_PAGE).optional(),
  memberLimit: z.coerce.number().int().min(1).max(50).optional(),
}).strict();

export interface SmartSearchRunner {
  search(request: SmartSearchRequest): Promise<SmartSearchResponse>;
}

export interface SmartSearchRouterDependencies {
  authenticate: RequestHandler;
  authorizeSuperadmin: RequestHandler;
  service: SmartSearchRunner;
  detailService: {
    sale(input: SaleDetailRequest): Promise<unknown>;
    student(input: StudentDetailRequest): Promise<unknown>;
  };
}

const RecordIdSchema = z.string().uuid();
const SaleDetailQuerySchema = z.object({
  itemPage: z.coerce.number().int().min(1).max(100).default(1),
  itemLimit: z.coerce.number().int().min(1).max(100).default(25),
  activityPage: z.coerce.number().int().min(1).max(100).default(1),
  activityLimit: z.coerce.number().int().min(1).max(50).default(25),
}).strict();
const StudentDetailQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(100).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict();

export function createSmartSearchRouter(dependencies: SmartSearchRouterDependencies) {
  const router = Router();
  router.use(dependencies.authenticate);
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });
  router.get('/', dependencies.authorizeSuperadmin, (req, res, next) => {
    const parsed = SmartSearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid Smart Search request.',
        code: 'INVALID_REQUEST',
        details: parsed.error.issues.map(({ path, code }) => ({ path, code })),
      });
    }
    return executeSearch(dependencies.service, {
      query: parsed.data.q,
      page: parsed.data.page,
      limit: parsed.data.limit,
      ...(parsed.data.groupId ? { groupId: parsed.data.groupId } : {}),
      ...(parsed.data.memberPage ? { memberPage: parsed.data.memberPage } : {}),
      ...(parsed.data.memberLimit ? { memberLimit: parsed.data.memberLimit } : {}),
      role: (req as AuthRequest).user?.role ?? '',
    }, req, res, next);
  });
  router.get('/sales/:saleId', dependencies.authorizeSuperadmin, (req, res, next) => {
    const id = RecordIdSchema.safeParse(req.params.saleId);
    const query = SaleDetailQuerySchema.safeParse(req.query);
    if (!id.success || !query.success) return res.status(400).json({ error: 'Invalid sale detail request.', code: 'INVALID_REQUEST' });
    return executeDetail(() => dependencies.detailService.sale({
      role: (req as AuthRequest).user?.role ?? '', saleId: id.data,
      itemPage: query.data.itemPage, itemLimit: query.data.itemLimit,
      activityPage: query.data.activityPage, activityLimit: query.data.activityLimit,
    }), req, res, next);
  });
  router.get('/students/:studentId', dependencies.authorizeSuperadmin, (req, res, next) => {
    const id = RecordIdSchema.safeParse(req.params.studentId);
    const query = StudentDetailQuerySchema.safeParse(req.query);
    if (!id.success || !query.success) return res.status(400).json({ error: 'Invalid student detail request.', code: 'INVALID_REQUEST' });
    return executeDetail(() => dependencies.detailService.student({
      role: (req as AuthRequest).user?.role ?? '', studentId: id.data, page: query.data.page, limit: query.data.limit,
    }), req, res, next);
  });
  return router;
}

async function executeSearch(
  service: SmartSearchRunner,
  input: SmartSearchRequest,
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    return res.json(await service.search(input));
  } catch (error) {
    if (error instanceof SmartSearchServiceError) {
      return res.status(error.status).json({
        error: error.message,
        code: error.code,
        ...(error.details === undefined ? {} : { details: error.details }),
      });
    }
    return next(error);
  }
}

async function executeDetail(run: () => Promise<unknown>, _req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'private, no-store');
  try { return res.json(await run()); }
  catch (error) {
    if (error instanceof SmartSearchDetailError) return res.status(error.status).json({ error: error.message, code: error.code });
    return next(error);
  }
}
