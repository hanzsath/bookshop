import type { NextFunction, Request, Response } from 'express';
import type { AuthRequest } from './authenticate.js';
import { authenticate } from './authenticate.js';
import {
  isMaintenanceExempt,
  isMaintenanceSuperadminReadAllowed,
  parseMaintenanceState,
} from '../modules/maintenance/maintenance-state.js';

interface SettingReader {
  findUnique(args: { where: { key: string } }): Promise<{ value: unknown } | null>;
}

type AuthenticateMiddleware = (req: AuthRequest, res: Response, next: NextFunction) => unknown;

export function createMaintenanceModeMiddleware(
  readSetting: SettingReader['findUnique'],
  authenticateRequest: AuthenticateMiddleware = authenticate,
) {
  return async function maintenanceMode(req: AuthRequest, res: Response, next: NextFunction) {
    // Express route matching is case-insensitive by default. Match the API
    // mount boundary the same way, without decoding or rewriting the path.
    const apiPrefix = /^\/api(?=\/|$)/i;
    const prefixMatch = apiPrefix.exec(req.path);
    if (!prefixMatch) return next();
    const path = req.path.slice(prefixMatch[0].length).toLowerCase() || '/';
    if (isMaintenanceExempt(req.method, path)) return next();

    let readFailure: unknown;
    try {
      const row = await readSetting({ where: { key: 'global_maintenance' } });
      if (!parseMaintenanceState(row?.value).enabled) return next();
    } catch (error) {
      readFailure = error;
    }

    // Resolve identity from the existing session cookie and database session;
    // never trust caller-supplied role headers or payload fields.
    return authenticateRequest(req, res, (authError?: unknown) => {
      if (authError) return next(authError);
      if (res.headersSent) return;
      if (req.user?.role === 'superadmin' && isMaintenanceSuperadminReadAllowed(req.method, path)) {
        return next();
      }

      res.setHeader('Cache-Control', 'no-store');
      if (readFailure) {
        res.setHeader('Retry-After', '30');
        return res.status(503).json({
          error: 'Maintenance status is temporarily unavailable. Please retry shortly.',
          code: 'MAINTENANCE_STATUS_UNAVAILABLE',
        });
      }
      res.setHeader('Retry-After', '300');
      return res.status(503).json({
        error: 'The system is temporarily unavailable for maintenance.',
        code: 'MAINTENANCE_MODE',
      });
    });
  };
}
