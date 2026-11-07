import { Response, NextFunction } from 'express';
import { AuthRequest } from './authenticate.js';

const PERMISSIONS: Record<string, string[]> = {
  'users:manage':     ['superadmin'],
  'audit:view':       ['superadmin', 'admin'],
  'sales:void':       ['superadmin', 'admin'],
  'stock:adjust':     ['superadmin', 'admin', 'user'],
  'sales:create':     ['superadmin', 'admin', 'user'],
  'items:edit':       ['superadmin', 'admin'],
  'salaries:enter':   ['superadmin', 'admin'],
  'reports:view':     ['superadmin', 'admin', 'user', 'viewer'],
  'exports:create':   ['superadmin', 'admin', 'user'],
  'students:view':    ['superadmin', 'admin', 'user', 'viewer'],
  'students:edit':    ['superadmin', 'admin', 'user'],
  'companies:edit':   ['superadmin', 'admin'],
  'settings:edit':    ['superadmin', 'admin'],
  'other-invoices:view':     ['superadmin', 'admin', 'user', 'viewer'],
  'other-invoices:create':   ['superadmin', 'admin', 'user'],
  'other-invoices:void':     ['superadmin', 'admin'],
  'other-invoices:settings': ['superadmin', 'admin'],
};

export function authorize(permission: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    const allowed = PERMISSIONS[permission] ?? [];
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
