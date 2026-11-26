import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import logoRoutes from './logo-routes.js';
import { withMaintenanceProtectedAppSettingsTransaction, withMaintenanceProtectedTransaction } from '../maintenance/maintenance-transactions.js';

const router = Router();
router.use(authenticate);
router.use('/logo', logoRoutes);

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
router.get('/business', asyncHandler(async (_req, res) => {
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
}));

// ----------------------------------------------------------------
// PATCH /api/settings/business — admin + superadmin only
// ----------------------------------------------------------------
router.patch(
  '/business',
  authorize('settings:edit'),
  validate(BusinessSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const payload = {
      name: req.body.name,
      tagline: req.body.tagline || null,
      address: req.body.address || null,
      phone: req.body.phone || null,
      email: req.body.email === '' ? null : req.body.email || null,
    };

    const setting = await withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
      const saved = await tx.appSetting.upsert({
        where: { key: 'business_info' },
        create: { key: 'business_info', value: payload, updatedBy: req.user!.id },
        update: { value: payload, updatedBy: req.user!.id },
      });
      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'settings.business_updated',
          entityType: 'app_setting',
          details: payload,
        },
      });
      return saved;
    });

    res.json(setting.value);
  })
);

// ----------------------------------------------------------------
// GET /api/settings/packing — any authenticated user
// ----------------------------------------------------------------
router.get('/packing', asyncHandler(async (_req, res) => {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'default_packing_charge' },
  });
  const value = setting?.value as any;
  const numeric = typeof value === 'number' ? value : parseFloat(String(value ?? 50));
  res.json({ packingCharge: isFinite(numeric) ? numeric : 50 });
}));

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
  asyncHandler(async (req: AuthRequest, res) => {
    const value = req.body.packingCharge;

    const setting = await withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
      const saved = await tx.appSetting.upsert({
        where: { key: 'default_packing_charge' },
        create: { key: 'default_packing_charge', value, updatedBy: req.user!.id },
        update: { value, updatedBy: req.user!.id },
      });
      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'settings.packing_updated',
          entityType: 'app_setting',
          details: { packingCharge: value },
        },
      });
      return saved;
    });

    res.json({ packingCharge: setting.value });
  })
);

// ----------------------------------------------------------------
// Others Billing settings
// ----------------------------------------------------------------

const DEFAULT_OTHER_INVOICE_SETTINGS = {
  prefix: 'KE',
  salesPersonName: null,
  businessEmail: null,
  bankName: null,
  bankAccountHolderName: null,
  bankAccountNumber: null,
  bankBranch: null,
  businessPhone: null,
};

export const OtherInvoiceSettingsSchema = z.object({
  prefix: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Z0-9]+$/, 'Prefix must contain uppercase letters and numbers only')
    .optional(),

  salesPersonName: z.string().trim().max(120).nullable().optional(),

  businessEmail: z
    .string()
    .trim()
    .max(254)
    .email()
    .nullable()
    .or(z.literal(''))
    .optional(),

  bankName: z.string().trim().max(150).nullable().optional(),
  bankAccountHolderName: z.string().trim().max(150).nullable().optional(),
  bankAccountNumber: z.string().trim().max(100).nullable().optional(),
  bankBranch: z.string().trim().max(150).nullable().optional(),
  businessPhone: z.string().trim().max(50).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, {
  message: 'At least one setting must be provided',
});

export function mergeOtherInvoiceSettings(
  existing: Prisma.JsonObject,
  updates: Prisma.InputJsonObject,
): Prisma.InputJsonObject {
  return { ...existing, ...updates };
}

export function normalizeOtherInvoiceSettings(value: unknown) {
  const stored =
    value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  const optionalText = (key: string) =>
    typeof stored[key] === 'string' ? stored[key] : null;

  return {
    ...DEFAULT_OTHER_INVOICE_SETTINGS,
    prefix: typeof stored.prefix === 'string' ? stored.prefix : 'KE',
    salesPersonName: optionalText('salesPersonName'),
    businessEmail: optionalText('businessEmail'),
    bankName: optionalText('bankName'),
    bankAccountHolderName: optionalText('bankAccountHolderName'),
    bankAccountNumber: optionalText('bankAccountNumber'),
    bankBranch: optionalText('bankBranch'),
    businessPhone: optionalText('businessPhone'),
  };
}

// GET /api/settings/other-invoices
router.get(
  '/other-invoices',
  authorize('other-invoices:settings'),
  asyncHandler(async (_req, res) => {
    const setting = await prisma.appSetting.findUnique({
      where: { key: 'other_invoice_settings' },
    });

    res.json(normalizeOtherInvoiceSettings(setting?.value));
  })
);

// PATCH /api/settings/other-invoices
router.patch(
  '/other-invoices',
  authorize('other-invoices:settings'),
  validate(OtherInvoiceSettingsSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const payload: Record<string, Prisma.InputJsonValue | null> = {};
    for (const key of [
      'prefix',
      'salesPersonName',
      'businessEmail',
      'bankName',
      'bankAccountHolderName',
      'bankAccountNumber',
      'bankBranch',
      'businessPhone',
    ] as const) {
      if (req.body[key] === undefined) continue;
      const value = req.body[key];
      payload[key] = typeof value === 'string' ? value.trim() || null : value;
    }

    const setting = await withMaintenanceProtectedAppSettingsTransaction(async (tx) => {
      const current = await tx.appSetting.findUnique({
        where: { key: 'other_invoice_settings' },
      });
      const existingValue =
        current?.value && typeof current.value === 'object' && !Array.isArray(current.value)
          ? current.value as Prisma.JsonObject
          : {};
      const value = mergeOtherInvoiceSettings(existingValue, payload);
      const saved = await tx.appSetting.upsert({
        where: { key: 'other_invoice_settings' },
        create: {
          key: 'other_invoice_settings',
          value,
          updatedBy: req.user!.id,
        },
        update: {
          value,
          updatedBy: req.user!.id,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'settings.other_invoice_updated',
          entityType: 'app_setting',
          details: {
            updatedFields: Object.keys(payload),
          },
        },
      });

      return saved;
    });

    res.json(normalizeOtherInvoiceSettings(setting.value));
  })
);

// ----------------------------------------------------------------
// GET /api/settings/preferences — current authenticated user
// ----------------------------------------------------------------

const NewSalePreferencesSchema = z.object({
  itemView: z.enum(['grid', 'list']),
  itemsPerRow: z.union([
    z.literal(2),
    z.literal(4),
    z.literal(6),
    z.literal(8),
  ]),
}).strict();

const DEFAULT_NEW_SALE_PREFERENCES = {
  itemView: 'grid' as const,
  itemsPerRow: 4 as const,
};

router.get('/preferences', asyncHandler(async (req: AuthRequest, res) => {
  const preference = await prisma.userPreference.findUnique({
    where: { userId: req.user!.id },
  });

  const stored = preference?.value as Record<string, unknown> | undefined;

  const parsed = NewSalePreferencesSchema.safeParse({
    ...DEFAULT_NEW_SALE_PREFERENCES,
    ...(stored ?? {}),
  });

  res.json(
    parsed.success ? parsed.data : DEFAULT_NEW_SALE_PREFERENCES,
  );
}));

// ----------------------------------------------------------------
// PATCH /api/settings/preferences — current authenticated user
// ----------------------------------------------------------------

router.patch(
  '/preferences',
  validate(NewSalePreferencesSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const preferences = {
      itemView: req.body.itemView,
      itemsPerRow: req.body.itemsPerRow,
    };

    const saved = await withMaintenanceProtectedTransaction((tx) => tx.userPreference.upsert({
      where: { userId: req.user!.id },
      create: {
        userId: req.user!.id,
        value: preferences,
      },
      update: {
        value: preferences,
      },
    }));

    res.json(saved.value);
  }),
);

export default router;
