import type { RequestHandler } from 'express';
import { z } from 'zod';

export const MAX_SEARCH_TEXT_LENGTH = 100;
export const MAX_REQUEST_TARGET_BYTES = 8 * 1024;

export const OptionalSearchTextSchema = z.string().max(MAX_SEARCH_TEXT_LENGTH).optional();

export function requestTargetLimit(maxBytes = MAX_REQUEST_TARGET_BYTES): RequestHandler {
  return (req, res, next) => {
    if (Buffer.byteLength(req.originalUrl, 'utf8') > maxBytes) {
      return res.status(414).json({ error: 'Request target is too long' });
    }
    return next();
  };
}
