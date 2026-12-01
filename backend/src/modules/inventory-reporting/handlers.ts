import type { Request, Response } from 'express';
import { generateReports } from './snapshot-service.js';
import { operationalDigest } from './projection.js';
import { ReportError } from './types.js';
import type { ReportScope } from './auth.js';

type Generator = typeof generateReports;
type Reports = Awaited<ReturnType<Generator>>;
export function createReportHandlers(generate: Generator = generateReports) {
  const handle = (select: (reports: Reports, scope?: ReportScope) => unknown, includeAdditionEvents = false, includeValuation: boolean | 'authorized' = false) => async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const scope = res.locals.inventoryReportScope;
      const reports = await generate({ includeAdditionEvents, includeValuation: includeValuation === true || (includeValuation === 'authorized' && scope === 'valuation') });
      res.json(select(reports, scope));
    } catch (error) {
      const reportError = error as { status?: number; code?: string };
      if (error instanceof ReportError || (reportError.status && reportError.code)) {
        return res.status(reportError.status ?? 500).json({ error: error instanceof Error ? error.message : 'Report could not be generated', code: reportError.code ?? 'REPORT_FAILED' });
      }
      return res.status(503).json({ error: 'Report is temporarily unavailable', code: 'REPORT_UNAVAILABLE' });
    }
  };
  return {
    stock: handle(r => r.stock),
    distribution: handle(r => r.distribution),
    additions: handle(r => r.additions, true),
    valuation: handle(r => r.valuation, false, true),
    digest: handle((r, scope) => scope === 'valuation' ? r : operationalDigest(r), true, 'authorized'),
  };
}
