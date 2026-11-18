import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);

  const error = err as { status?: unknown; message?: unknown; code?: unknown; type?: unknown } | null;
  const requestedStatus = error?.status;
  const status = typeof requestedStatus === 'number' &&
    Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599
    ? requestedStatus
    : 500;

  if (status >= 500) {
    console.error('[request error]', {
      method: req.method,
      status,
      code: typeof error?.code === 'string' && /^P\d{4}$/.test(error.code)
        ? error.code
        : undefined,
    });
  }

  if (error?.type === 'entity.parse.failed') {
    return res.status(status).json({ error: 'Invalid JSON request body' });
  }

  const message = status < 500 && typeof error?.message === 'string' && error.message
    ? error.message
    : 'Internal server error';
  res.status(status).json({ error: message });
}
