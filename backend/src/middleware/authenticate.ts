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

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.session_token;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: { include: { role: true } } },
  });

  if (!session || session.expiresAt < new Date() || !session.user.isActive) {
    return res.status(401).json({ error: 'Session invalid or expired' });
  }

  req.user = {
    id: session.user.id,
    username: session.user.username,
    displayName: session.user.displayName,
    role: session.user.role.name,
  };
  next();
}
