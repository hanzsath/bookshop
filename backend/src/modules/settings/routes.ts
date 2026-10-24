import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

// Shape of the business info blob in app_settings.
const BusinessSchema = z.object({
  name: z.string().min(1).max(120),
  tagline: z.string().max(200).optional().nullable(),
  address: z.string().max(300).optional().nullable(),
  phone: z.string().max(50).optional().nullable(),
  email: z
    .string()
    .email()
    .max(254)
    .optional()
    .nullable()
    .or(z.literal('')),
});

const DEFAULT_BUSINESS = {
  name: 'Kumari Enterprise',
  tagline: 'School Supplies & Student Packages',
  address: 'Eliwila, Makadura',
  phone: '076 792 7167',
  email: 'kumari@gmail.com',
};

// ----------------------------------------------------------------
// GET /api/settings/business — any authenticated user
// ----------------------------------------------------------------
router.get('/business', async (_req, res) => {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'business_info' },
  });
  const value = (setting?.value as any) ?? DEFAULT_BUSINESS;
  res.json({
    name: value.name ?? DEFAULT_BUSINESS.name,
    tagline: value.tagline ?? DEFAULT_BUSINESS.tagline,
    address: value.address ?? DEFAULT_BUSINESS.address,
    phone: value.phone ?? DEFAULT_BUSINESS.phone,
    email: value.email ?? DEFAULT_BUSINESS.email,
  });
});

// ----------------------------------------------------------------
// PATCH /api/settings/business — admin + superadmin only
// ----------------------------------------------------------------
router.patch(
  '/business',
  authorize('settings:edit'),
  validate(BusinessSchema),
  async (req: AuthRequest, res) => {
    const payload = {
      name: req.body.name,
      tagline: req.body.tagline || null,
      address: req.body.address || null,
      phone: req.body.phone || null,
      email: req.body.email === '' ? null : req.body.email || null,
    };

    const [setting] = await prisma.$transaction([
      prisma.appSetting.upsert({
        where: { key: 'business_info' },
        create: { key: 'business_info', value: payload, updatedBy: req.user!.id },
        update: { value: payload, updatedBy: req.user!.id },
      }),
      prisma.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'settings.business_updated',
          entityType: 'app_setting',
          details: payload,
        },
      }),
    ]);

    res.json(setting.value);
  }
);

// ----------------------------------------------------------------
// GET /api/settings/packing — any authenticated user
// ----------------------------------------------------------------
router.get('/packing', async (_req, res) => {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'default_packing_charge' },
  });
  const value = setting?.value as any;
  const numeric = typeof value === 'number' ? value : parseFloat(String(value ?? 50));
  res.json({ packingCharge: isFinite(numeric) ? numeric : 50 });
});

// ----------------------------------------------------------------
// PATCH /api/settings/packing — admin + superadmin only
// ----------------------------------------------------------------
const PackingSchema = z.object({
  packingCharge: z.coerce.number().min(0).max(100000),
});

router.patch(
  '/packing',
  authorize('settings:edit'),
  validate(PackingSchema),
  async (req: AuthRequest, res) => {
    const value = req.body.packingCharge;

    const [setting] = await prisma.$transaction([
      prisma.appSetting.upsert({
        where: { key: 'default_packing_charge' },
        create: { key: 'default_packing_charge', value, updatedBy: req.user!.id },
        update: { value, updatedBy: req.user!.id },
      }),
      prisma.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'settings.packing_updated',
          entityType: 'app_setting',
          details: { packingCharge: value },
        },
      }),
    ]);

    res.json({ packingCharge: setting.value });
  }
);

export default router;
