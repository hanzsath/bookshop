import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';

export function createAutomationAuth(expectedToken: string | undefined) {
  return function automationAuth(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    if (!expectedToken) {
      return res.status(503).json({
        error: 'Automation integration is not configured',
      });
    }

    const authorization = req.get('authorization');
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);

    if (!match) {
      return res.status(401).json({
        error: 'Missing or invalid automation token',
      });
    }

    const suppliedHash = crypto
      .createHash('sha256')
      .update(match[1])
      .digest();

    const expectedHash = crypto
      .createHash('sha256')
      .update(expectedToken)
      .digest();

    if (!crypto.timingSafeEqual(suppliedHash, expectedHash)) {
      return res.status(401).json({
        error: 'Missing or invalid automation token',
      });
    }

    return next();
  };
}
