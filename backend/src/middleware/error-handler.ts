import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    logRequestError(req.method, err);
    return next(new Error('Response interrupted'));
  }

  const error = err as { status?: unknown; message?: unknown; code?: unknown; type?: unknown } | null;
  const requestedStatus = error?.status;
  const status = typeof requestedStatus === 'number' &&
    Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599
    ? requestedStatus
    : 500;

  if (status >= 500) logRequestError(req.method, err, status);

  if (error?.type === 'entity.parse.failed') {
    return res.status(status).json({ error: 'Invalid JSON request body' });
  }

  const message = status < 500 && typeof error?.message === 'string' && error.message
    ? error.message
    : 'Internal server error';
  res.status(status).json({ error: message });
}

export function logRequestError(context: string, error: unknown, status = 500) {
  const code = (error as { code?: unknown } | null)?.code;
  console.error('[request error]', {
    context,
    status,
    code: typeof code === 'string' && /^P\d{4}$/.test(code) ? code : undefined,
  });
}
