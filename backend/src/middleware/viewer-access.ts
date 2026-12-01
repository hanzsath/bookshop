import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { authenticate, type AuthRequest } from './authenticate.js';

const UUID_SEGMENT = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const VIEW_ONLY_DETAIL = new RegExp(`^/(sales|students)/${UUID_SEGMENT}$`, 'i');
const COMPANY_ID = new RegExp(`^${UUID_SEGMENT}$`, 'i');

export function viewerCompanyPermissionAllowed(permission: string): boolean {
  return permission === 'students:view';
}

export function viewerGlobalPermissionAllowed(_permission: string): boolean {
  return false;
}

export function isViewerApiRequestAllowed(
  method: string,
  path: string,
  query: Record<string, unknown> = {},
): boolean {
  if (method.toUpperCase() !== 'GET') return false;
  if (path === '/companies') return query.filter === 'active';
  if (path === '/search') {
    return typeof query.q === 'string' && query.q.trim().length > 0 && query.q.length <= 100 &&
      typeof query.companyId === 'string' && COMPANY_ID.test(query.companyId);
  }
  if (path === '/sales' || path === '/students') return true;
  return VIEW_ONLY_DETAIL.test(path);
}

function bypassViewerGate(path: string): boolean {
  return path === '/auth' || path.startsWith('/auth/') ||
    path === '/maintenance' || path.startsWith('/maintenance/') ||
    path === '/automation' || path.startsWith('/automation/') ||
    path === '/health';
}

export function createViewerApiBoundary(authenticateRequest: RequestHandler = authenticate): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'OPTIONS' || bypassViewerGate(req.path)) {
      next();
      return;
    }

    authenticateRequest(req, res, () => {
      const authReq = req as AuthRequest;
      if (authReq.user?.role !== 'viewer' || isViewerApiRequestAllowed(req.method, req.path, req.query)) {
        next();
        return;
      }
      res.status(403).json({ error: 'Viewer access is limited to read-only Sales and Students access' });
    });
  };
}

export const viewerApiBoundary = createViewerApiBoundary();
