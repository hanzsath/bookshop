import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    logRequestFailure(req, err);
    return next(new Error('Response interrupted'));
  }

  const error = err as { status?: unknown; message?: unknown; code?: unknown; type?: unknown } | null;
  const requestedStatus = error?.status;
  const status = typeof requestedStatus === 'number' &&
    Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599
    ? requestedStatus
    : 500;

  if (status >= 500) logRequestFailure(req, err, status);

  if (error?.type === 'entity.parse.failed') {
    return res.status(status).json({ error: 'Invalid JSON request body' });
  }

  const message = status < 500 && typeof error?.message === 'string' && error.message
    ? error.message
    : 'Internal server error';
  res.status(status).json({ error: message });
}

function logRequestFailure(req: Request, error: unknown, status = 500) {
  if (!/^\/api\/search\/smart(?:\/|$)/.test(req.path)) {
    logRequestError(req.method, error, status);
    return;
  }

  const details = error as {
    name?: unknown;
    code?: unknown;
    diagnosticStage?: unknown;
    diagnosticRequestId?: unknown;
    meta?: { code?: unknown } | null;
  } | null;
  // Search values may be embedded in database messages or stack diagnostics.
  // Keep bounded operational identifiers while omitting messages and stacks.
  logRequestError('smart-search', {
    name: details?.name,
    code: details?.code,
    diagnosticStage: details?.diagnosticStage,
    diagnosticRequestId: details?.diagnosticRequestId,
    meta: details?.meta ? { code: details.meta.code } : undefined,
  }, status);
}

export function logRequestError(context: string, error: unknown, status = 500) {
  const details = error as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
    stack?: unknown;
    diagnosticStage?: unknown;
    diagnosticRequestId?: unknown;
    meta?: { code?: unknown; message?: unknown } | null;
  } | null;
  const code = details?.code;
  const metaCode = details?.meta?.code;
  const metaMessage = details?.meta?.message;
  const safeMetaMessage = typeof metaMessage === 'string'
    ? metaMessage
      // Prisma's raw-query metadata can include SQL literals or invalid input.
      // Never log parameter arrays, SQL, credentials, or request bodies.
      .replace(/'(?:''|[^'])*'/g, "'[redacted]'")
      .replace(/"(?:""|[^"])*"/g, '"[redacted]"')
      .replace(/\b(password|token|secret|authorization)\b\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
      .replace(/\s+/g, ' ')
      .slice(0, 300)
    : undefined;
  const safeMessage = typeof details?.message === 'string'
    ? details.message
      .replace(/'(?:''|[^'])*'/g, "'[redacted]'")
      .replace(/"(?:""|[^"])*"/g, '"[redacted]"')
      .replace(/\b(password|token|secret|authorization)\b\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
      .replace(/\s+/g, ' ')
      .slice(0, 400)
    : undefined;
  const safeStack = typeof details?.stack === 'string'
    ? details.stack.split('\n').slice(1, 9).map((line) => line.trim().slice(0, 300)).join('\n').slice(0, 2000)
    : undefined;
  const safeRequestId = typeof details?.diagnosticRequestId === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(details.diagnosticRequestId)
    ? details.diagnosticRequestId
    : undefined;
  console.error('[request error]', {
    context,
    status,
    errorName: typeof details?.name === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(details.name) ? details.name : undefined,
    errorMessage: safeMessage,
    stack: safeStack,
    stage: typeof details?.diagnosticStage === 'string' ? details.diagnosticStage.slice(0, 80) : undefined,
    requestId: safeRequestId,
    code: typeof code === 'string' && /^P\d{4}$/.test(code) ? code : undefined,
    databaseCode: typeof metaCode === 'string' && /^[A-Z0-9]+$/.test(metaCode)
      ? metaCode
      : undefined,
    databaseMessage: safeMetaMessage,
  });
}
