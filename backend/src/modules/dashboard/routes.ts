import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/async-handler.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorizeRole } from '../../middleware/authorize-role.js';
import { validate } from '../../middleware/validate.js';
import { getOperationalDashboard, getSuperadminDashboard, permittedCompanyIds } from './analytics.js';
import {
  DashboardPeriodObjectSchema,
  DashboardPeriodSchema,
  validateDashboardPeriod,
} from './dashboard-period.js';

const router = Router();
router.use(authenticate);

const CommandCenterQuerySchema = DashboardPeriodObjectSchema.extend({
  dailyUserId: z.string().uuid().optional(),
  sellerOffset: z.coerce.number().int().min(0).max(100_000).default(0),
  companyOffset: z.coerce.number().int().min(0).max(100_000).default(0),
}).strict().superRefine(validateDashboardPeriod);

router.get(
  '/operational',
  validate(DashboardPeriodSchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const companyIds = await permittedCompanyIds(req.user!.id, req.user!.role);
    if (!companyIds.length) {
      return res.status(403).json({ error: 'You do not have access to any active company dashboard.' });
    }
    res.json(await getOperationalDashboard(req.user!, companyIds, DashboardPeriodSchema.parse(req.query)));
  }),
);

router.get(
  '/command-center',
  authorizeRole('superadmin'),
  validate(CommandCenterQuerySchema, 'query'),
  asyncHandler(async (req: AuthRequest, res) => {
    const query = CommandCenterQuerySchema.parse(req.query);
    const { dailyUserId, sellerOffset, companyOffset, ...period } = query;
    res.json(await getSuperadminDashboard(period, dailyUserId, sellerOffset, companyOffset));
  }),
);

export default router;
