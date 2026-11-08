import { Response, NextFunction } from 'express';
import { AuthRequest } from './authenticate.js';
import { hasCompanyPermission } from '../lib/company-permissions.js';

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

      if (!companyId || !UUID_PATTERN.test(companyId)) {
        return res.status(400).json({
          error: 'A valid company ID is required',
        });
      }

      const allowed = await hasCompanyPermission({
        userId: req.user.id,
        role: req.user.role,
        companyId,
        permission,
      });

      if (!allowed) {
        return res.status(403).json({
          error: 'You do not have permission to access this company resource',
        });
      }

      return next();
    })().catch(next);
  };
}
