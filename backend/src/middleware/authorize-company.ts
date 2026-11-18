import { Response, NextFunction } from 'express';
import { AuthRequest } from './authenticate.js';
import { hasCompanyPermission } from '../lib/company-permissions.js';
import {
  evaluateCompanyPermission,
  isPermissionEvaluatorEnabled,
} from '../lib/permission-evaluator.js';

type CompanyIdResolver = (req: AuthRequest) => string | undefined;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function authorizeCompany(
  permission: string,
  resolveCompanyId: CompanyIdResolver,
) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    void (async () => {
      if (!req.user) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      const companyId = resolveCompanyId(req);

      if (typeof companyId !== 'string' || !UUID_PATTERN.test(companyId)) {
        return res.status(400).json({
          error: 'A valid company ID is required',
        });
      }

      const result = isPermissionEvaluatorEnabled()
        ? await evaluateCompanyPermission(req.user.id, permission, companyId)
        : {
            allowed: await hasCompanyPermission({
              userId: req.user.id,
              role: req.user.role,
              companyId,
              permission,
            }),
            reason: 'default-deny' as const,
          };

      if (!result.allowed) {
        if (result.reason === 'inactive-user' || result.reason === 'unauthenticated') {
          return res.status(401).json({ error: 'Not authenticated' });
        }
        return res.status(403).json({
          error: 'You do not have permission to access this company resource',
        });
      }

      return next();
    })().catch(next);
  };
}
