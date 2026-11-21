import type { Response, NextFunction } from 'express';
import type { AuthRequest } from '../../middleware/authenticate.js';
import { itemSalesSummaryRoleAllowed } from './item-sales-summary-rules.js';

export function inactiveCompanyHistoryAllowed(input: {
  hasMembership: boolean;
  companyOverride: string | null;
  permissionEvaluatorEnabled: boolean;
  permissionDefinitionAvailable: boolean;
  roleDefault: string | null;
  legacyRoleAllowed: boolean;
}): boolean {
  if (!input.hasMembership || input.companyOverride === 'deny') return false;
  if (input.permissionEvaluatorEnabled && !input.permissionDefinitionAvailable) return false;
  if (input.companyOverride === 'grant') return true;
  return input.permissionEvaluatorEnabled
    ? input.roleDefault === 'allow'
    : input.legacyRoleAllowed;
}

export function requireItemSalesSummaryRole(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  if (!itemSalesSummaryRoleAllowed(req.user.role)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  next();
}
