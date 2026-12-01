import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { prisma } from '../config/database.js';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    displayName: string;
    role: string;
  };
}

type SessionRecord = {
  expiresAt: Date;
  user: {
    id: string;
    username: string;
    displayName: string;
    isActive: boolean;
    role: { name: string };
  };
};

type SessionLookupArgs = {
  where: { tokenHash: string };
  select: {
    expiresAt: true;
    user: {
      select: {
        id: true;
        username: true;
        displayName: true;
        isActive: true;
        role: { select: { name: true } };
      };
    };
  };
};

export function createSessionLookup(
  findUnique: (args: SessionLookupArgs) => Promise<SessionRecord | null>,
) {
  return (tokenHash: string) => findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          username: true,
          displayName: true,
          isActive: true,
          role: { select: { name: true } },
        },
      },
    },
  });
}

export function createAuthenticate(
  findSession: (tokenHash: string) => Promise<SessionRecord | null>,
) {
  const authenticatedRequests = new WeakSet<Request>();
  return async function authenticateWithLookup(req: AuthRequest, res: Response, next: NextFunction) {
    if (authenticatedRequests.has(req)) {
      next();
      return;
    }
    try {
      const token = req.cookies?.session_token;
      if (!token) return res.status(401).json({ error: 'Not authenticated' });

      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const session = await findSession(tokenHash);

      if (!session || session.expiresAt < new Date() || !session.user.isActive) {
        return res.status(401).json({ error: 'Session invalid or expired' });
      }

      req.user = {
        id: session.user.id,
        username: session.user.username,
        displayName: session.user.displayName,
        role: session.user.role.name,
      };
      authenticatedRequests.add(req);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const authenticate = createAuthenticate(createSessionLookup((args) =>
  prisma.session.findUnique(args),
));
