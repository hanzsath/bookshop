import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { createAutomationAuth } from '../../middleware/automation-auth.js';
import { validate } from '../../middleware/validate.js';
import { getDailyStockReport } from './daily-report-service.js';
import { parseReportDate } from './daily-report-rules.js';
import { createReportAuth } from '../inventory-reporting/auth.js';
import { createReportHandlers } from '../inventory-reporting/handlers.js';
import { createInventoryPdfHandlers } from '../inventory-reporting/pdf/http.js';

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

router.get(
  '/stock/daily-report',
  createAutomationAuth(env.AUTOMATION_API_TOKEN),
  validate(ReportQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const date = req.query.date as string;
    const report = await getDailyStockReport(date);
    res.json(report);
  }),
);

const operationalAuth = createReportAuth({ operational: env.AUTOMATION_API_TOKEN, valuation: env.AUTOMATION_VALUATION_API_TOKEN }, ['operational', 'valuation']);
const valuationAuth = createReportAuth({ valuation: env.AUTOMATION_VALUATION_API_TOKEN }, ['valuation']);
const digestAuth = createReportAuth({ operational: env.AUTOMATION_API_TOKEN, valuation: env.AUTOMATION_VALUATION_API_TOKEN }, ['operational', 'valuation']);
const reportHandlers = createReportHandlers();
const pdfHandlers = createInventoryPdfHandlers();
router.get('/reports/stock', operationalAuth, asyncHandler(reportHandlers.stock));
router.get('/reports/stock-distribution', operationalAuth, asyncHandler(reportHandlers.distribution));
router.get('/reports/stock-additions', operationalAuth, asyncHandler(reportHandlers.additions));
router.get('/reports/stock-valuation', valuationAuth, asyncHandler(reportHandlers.valuation));
router.get('/reports/digest', digestAuth, asyncHandler(reportHandlers.digest));
router.get('/reports/stock/pdf', operationalAuth, pdfHandlers.stock);
router.get('/reports/stock-distribution/pdf', operationalAuth, pdfHandlers.distribution);
router.get('/reports/stock-additions/pdf', operationalAuth, pdfHandlers.additions);
router.get('/reports/stock-valuation/pdf', valuationAuth, pdfHandlers.valuation);

export default router;
