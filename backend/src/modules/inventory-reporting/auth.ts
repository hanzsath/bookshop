import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type ReportScope = 'operational' | 'valuation';
declare global { namespace Express { interface Locals { inventoryReportScope?: ReportScope } } }

function matches(supplied: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(supplied).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}
export function createReportAuth(credentials: Partial<Record<ReportScope, string>>, allowed: ReportScope[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const available = allowed.map((scope) => [scope, credentials[scope]] as const).filter((x): x is readonly [ReportScope, string] => Boolean(x[1]));
    if (!available.length) return res.status(503).json({ error: 'Report integration is not configured', code: 'REPORT_AUTH_NOT_CONFIGURED' });
    const match = req.get('authorization')?.match(/^Bearer ([^\s]+)$/i);
    if (!match) return res.status(401).json({ error: 'Missing or invalid report token', code: 'REPORT_UNAUTHORIZED' });
    let recognizedDisallowed = false;
    for (const [scope, token] of Object.entries(credentials) as [ReportScope, string][]) {
      if (token && matches(match[1], token)) {
        if (allowed.includes(scope)) { res.locals.inventoryReportScope = scope; return next(); }
        recognizedDisallowed = true;
      }
    }
    if (recognizedDisallowed) return res.status(403).json({ error: 'Report access is not authorized for this credential', code: 'REPORT_FORBIDDEN' });
    return res.status(401).json({ error: 'Missing or invalid report token', code: 'REPORT_UNAUTHORIZED' });
  };
}

export function requireValuationScope(req: Request, res: Response, next: NextFunction) {
  if (res.locals.inventoryReportScope !== 'valuation') {
    return res.status(403).json({ error: 'Financial report access is not authorized', code: 'REPORT_FORBIDDEN' });
  }
  return next();
}
