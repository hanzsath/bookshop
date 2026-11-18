import type { RequestHandler } from 'express';

export function createRequestConcurrencyLimit(
  maxActive: number,
  retryAfterSeconds = 30,
): RequestHandler {
  if (!Number.isInteger(maxActive) || maxActive < 1) {
    throw new Error('maxActive must be a positive integer');
  }
  if (!Number.isInteger(retryAfterSeconds) || retryAfterSeconds < 1) {
    throw new Error('retryAfterSeconds must be a positive integer');
  }

  let active = 0;

  return (_req, res, next) => {
    if (active >= maxActive) {
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: 'Too many exports are running. Retry shortly.' });
    }

    active += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      active -= 1;
    };

    res.once('finish', release);
    res.once('close', release);
    return next();
  };
}

// Current production topology has one PM2 API process. This is process-local;
// use a shared queue/semaphore if the API is scaled to multiple processes.
export const reportExportConcurrencyLimit = createRequestConcurrencyLimit(2, 30);
