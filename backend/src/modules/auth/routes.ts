import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import crypto from 'node:crypto';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { getAllowedGlobalPermissions } from '../../middleware/authorize.js';
import { verifyTurnstile } from '../../lib/turnstile.js';

const router = Router();
const SESSION_DAYS = 7;

const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  turnstileToken: z.string().min(1).max(2048),
});

// ----------------------------------------------------------------
// POST /login
// ----------------------------------------------------------------
router.post('/login', validate(LoginSchema), asyncHandler(async (req, res) => {
  const { username, password, turnstileToken } = req.body;
  // ---- Cloudflare Turnstile verification ----
  const captchaValid = await verifyTurnstile(
    turnstileToken,
    req.ip,
  );

  if (!captchaValid) {
    return res.status(403).json({
      error: 'CAPTCHA verification failed. Please try again.',
    });
  }

  const ip = req.ip ?? null;
  const userAgent = req.headers['user-agent'] ?? null;

  const user = await prisma.user.findUnique({
    where: { username },
    include: { role: true },
  });

  // ---- Failure: unknown user or inactive ----
  if (!user || !user.isActive) {
    await prisma.auditLog
      .create({
        data: {
          userId: null,
          action: 'auth.login_failed',
          entityType: 'auth',
          details: {
            username,
            reason: user ? 'inactive' : 'unknown_user',
            ip,
            userAgent,
          },
        },
      })
      .catch(() => {
        // Never let audit failures block the login response
      });
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  // ---- Failure: wrong password ----
  const ok = await argon2.verify(user.passwordHash, password);
  if (!ok) {
    await prisma.auditLog
      .create({
        data: {
          userId: user.id,
          action: 'auth.login_failed',
          entityType: 'auth',
          details: {
            username,
            reason: 'bad_password',
            ip,
            userAgent,
          },
        },
      })
      .catch(() => {});
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const permissions = await getAllowedGlobalPermissions(user.id, user.role.name);

  // ---- Success ----
  const token = crypto.randomBytes(48).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);

  const sessionCreated = await prisma.$transaction(async (tx) => {
    // Lock the same user row as password reset before writing a session.
    const updated = await tx.user.updateMany({
      where: { id: user.id, isActive: true, passwordHash: user.passwordHash },
      data: { lastLoginAt: new Date() },
    });
    if (updated.count === 0) return false;

    await tx.session.create({ data: { userId: user.id, tokenHash, expiresAt } });
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'auth.login_success',
        entityType: 'auth',
        details: { username: user.username, ip, userAgent },
      },
    });
    return true;
  });

  if (!sessionCreated) return res.status(401).json({ error: 'Invalid credentials' });

  res.cookie('session_token', token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: expiresAt,
    path: '/',
  });

  res.json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role.name,
      permissions,
    },
  });
}));

// ----------------------------------------------------------------
// POST /logout
// ----------------------------------------------------------------
router.post('/logout', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const token = req.cookies?.session_token;
  if (token) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await prisma.session.deleteMany({ where: { tokenHash } });
  }

  if (req.user) {
    await prisma.auditLog
      .create({
        data: {
          userId: req.user.id,
          action: 'auth.logout',
          entityType: 'auth',
          details: {
            username: req.user.username,
            ip: req.ip ?? null,
            userAgent: req.headers['user-agent'] ?? null,
          },
        },
      })
      .catch(() => {});
  }

  res.clearCookie('session_token', { path: '/' });
  res.json({ ok: true });
}));

// ----------------------------------------------------------------
// GET /me
// ----------------------------------------------------------------
router.get('/me', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const user = req.user!;
  const permissions = await getAllowedGlobalPermissions(user.id, user.role);
  res.json({ user: { ...user, permissions } });
}));

export default router;
