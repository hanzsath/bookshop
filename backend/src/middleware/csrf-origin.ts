import type { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function requestOrigin(req: Request): string | null {
  const origin = req.get('origin');
  if (origin !== undefined) {
    if (origin === 'null') return null;
    try {
      return new URL(origin).origin;
    } catch {
      return null;
    }
  }

  const referer = req.get('referer');
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

function configuredOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Cookie-authenticated APIs must only accept unsafe browser requests from the
 * configured frontend origin. Automation uses a separate bearer credential
 * and is excluded from this ambient-cookie CSRF check.
 */
export function createCsrfOriginProtection(allowedOrigin: string) {
  const expectedOrigin = configuredOrigin(allowedOrigin);

  return function csrfOriginProtection(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    if (SAFE_METHODS.has(req.method.toUpperCase())) return next();

    const path = req.path;
    if (path === '/automation' || path.startsWith('/automation/')) return next();

    if (!expectedOrigin || requestOrigin(req) !== expectedOrigin) {
      return res.status(403).json({ error: 'Request origin is not allowed' });
    }

    return next();
  };
}
