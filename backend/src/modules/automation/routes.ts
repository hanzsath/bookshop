import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { createAutomationAuth } from '../../middleware/automation-auth.js';
import { validate } from '../../middleware/validate.js';
import { getDailyStockReport } from './daily-report-service.js';
import { parseReportDate } from './daily-report-rules.js';

const router = Router();

const ReportQuerySchema = z.object({
  date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      try {
        parseReportDate(value);
        return true;
      } catch {
        return false;
      }
    }, 'Invalid calendar date'),
});

router.use(createAutomationAuth(env.AUTOMATION_API_TOKEN));

router.get(
  '/stock/daily-report',
  validate(ReportQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const date = req.query.date as string;
    const report = await getDailyStockReport(date);
    res.json(report);
  }),
);

export default router;
