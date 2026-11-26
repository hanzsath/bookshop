import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import { authenticate, type AuthRequest } from '../../middleware/authenticate.js';
import { authorizeRole } from '../../middleware/authorize-role.js';
import { validate } from '../../middleware/validate.js';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  MAINTENANCE_SETTING_KEY,
  maintenancePublicStatus,
  maintenanceAuditChange,
  parseMaintenanceState,
  readMaintenanceState,
} from './maintenance-state.js';
import { withMaintenanceSettingsTransaction } from './maintenance-transactions.js';

const router = Router();
export const MaintenanceUpdateSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().min(1).max(500),
  confirmed: z.boolean().optional(),
  durationMinutes: z.number().finite().int().min(5).max(1440).optional(),
}).strict().refine((value) => !value.enabled || value.confirmed === true, {
  message: 'Explicit confirmation is required to enable maintenance mode',
  path: ['confirmed'],
});

async function readState() {
  return readMaintenanceState(prisma);
}

// Safe public response: no actor IDs, timestamps, or settings metadata.
router.get('/status', asyncHandler(async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(maintenancePublicStatus(await readState(), new Date()));
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '30');
    res.status(503).json({
      error: 'Maintenance status is temporarily unavailable.',
      code: 'MAINTENANCE_STATUS_UNAVAILABLE',
    });
  }
}));

router.use(authenticate, authorizeRole('superadmin'));

router.get('/settings', asyncHandler(async (_req, res) => {
  const state = await readState();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    enabled: state.enabled,
    message: state.message,
    enabledAt: state.enabledAt,
    estimatedEndAt: state.enabled ? state.estimatedEndAt : null,
    updatedAt: state.updatedAt,
  });
}));

router.put('/settings', validate(MaintenanceUpdateSchema), asyncHandler(async (req: AuthRequest, res) => {
  const actorId = req.user!.id;
  const message = req.body.message.trim() || DEFAULT_MAINTENANCE_MESSAGE;
  const saved = await withMaintenanceSettingsTransaction(async (tx) => {
    const currentRow = await tx.appSetting.findUnique({ where: { key: MAINTENANCE_SETTING_KEY } });
    const previous = parseMaintenanceState(currentRow?.value);
    if (req.body.enabled) {
      const activeSuperadmins = await tx.user.count({
        where: { isActive: true, role: { name: 'superadmin' } },
      });
      if (activeSuperadmins < 1) {
        throw Object.assign(new Error('Maintenance mode cannot be enabled without an active superadmin recovery account'), { status: 409 });
      }
    }
    const now = new Date();
    const nowIso = now.toISOString();
    const startsPeriod = req.body.enabled && !previous.enabled;
    const next = {
      enabled: req.body.enabled as boolean,
      message,
      enabledAt: req.body.enabled ? (startsPeriod ? nowIso : previous.enabledAt) : previous.enabledAt,
      enabledBy: req.body.enabled ? (startsPeriod ? actorId : previous.enabledBy) : previous.enabledBy,
      updatedAt: nowIso,
      estimatedEndAt: !req.body.enabled
        ? null
        : req.body.durationMinutes !== undefined
          ? new Date(now.getTime() + req.body.durationMinutes * 60_000).toISOString()
          : startsPeriod
            ? null
            : previous.estimatedEndAt,
    };
    const jsonValue = next as unknown as Prisma.InputJsonValue;

    const persisted = await tx.appSetting.upsert({
      where: { key: MAINTENANCE_SETTING_KEY },
      create: { key: MAINTENANCE_SETTING_KEY, value: jsonValue, updatedBy: actorId },
      update: { value: jsonValue, updatedBy: actorId },
    });
    const savedState = parseMaintenanceState(persisted.value);
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: 'settings.maintenance_updated',
        entityType: 'app_setting',
        details: maintenanceAuditChange(previous, savedState) as unknown as Prisma.InputJsonValue,
      },
    });
    return savedState;
  });

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    enabled: saved.enabled,
    message: saved.message,
    enabledAt: saved.enabledAt,
    estimatedEndAt: saved.enabled ? saved.estimatedEndAt : null,
    updatedAt: saved.updatedAt,
  });
}));

export default router;
