import {
  Router,
  Request,
  Response,
  NextFunction,
  RequestHandler,
} from 'express';
import multer from 'multer';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

import { prisma } from '../../config/database.js';
import { AuthRequest } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();

type AsyncRouteHandler = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => Promise<unknown>;

function asyncHandler(handler: AsyncRouteHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(
      handler(req as AuthRequest, res, next),
    ).catch(next);
  };
}


const LOGO_DIR =
  process.env.BUSINESS_LOGO_DIR ||
  '/var/lib/bookshop-management/uploads/company-logo';

const MAX_LOGO_SIZE = 2 * 1024 * 1024;

const mimeExtensions: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

interface LogoMetadata {
  filename: string;
  mimeType: string;
  size: number;
  updatedAt: string;
}

function isValidLogo(
  buffer: Buffer,
): { mimeType: string; extension: string } | null {
  // PNG signature
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    )
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // JPEG signature
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // WebP signature: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

function isSafeFilename(filename: string): boolean {
  return /^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(filename);
}

async function removeFile(filename: string): Promise<void> {
  if (!isSafeFilename(filename)) return;

  await unlink(join(LOGO_DIR, filename)).catch(() => undefined);
}

async function getLogoMetadata(): Promise<LogoMetadata | null> {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'business_logo' },
  });

  if (!setting) return null;

  const raw = setting.value;

  if (
    typeof raw !== 'object' ||
    raw === null ||
    Array.isArray(raw)
  ) {
    return null;
  }

  const value = raw as Record<string, unknown>;

  if (
    typeof value.filename !== 'string' ||
    !isSafeFilename(value.filename) ||
    typeof value.mimeType !== 'string' ||
    !Object.hasOwn(mimeExtensions, value.mimeType)
  ) {
    return null;
  }

  return {
    filename: value.filename,
    mimeType: value.mimeType,
    size: typeof value.size === 'number' ? value.size : 0,
    updatedAt:
      typeof value.updatedAt === 'string' ? value.updatedAt : '',
  };
}

export async function getBusinessLogoForDocument(): Promise<{
  buffer: Buffer;
  mimeType: 'image/png' | 'image/jpeg';
} | null> {
  const logo = await getLogoMetadata();
  if (!logo) return null;

  let buffer: Buffer;
  try {
    buffer = await readFile(join(LOGO_DIR, logo.filename));
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return null;
    }
    throw error;
  }

  if (logo.mimeType === 'image/webp') {
    return {
      buffer: await sharp(buffer).png().toBuffer(),
      mimeType: 'image/png',
    };
  }

  return {
    buffer,
    mimeType: logo.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
  };
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_LOGO_SIZE,
    files: 1,
  },
}).single('logo');

function handleLogoUpload(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  uploadMiddleware(req, res, (error: unknown) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;

      return res.status(status).json({
        error:
          error.code === 'LIMIT_FILE_SIZE'
            ? 'Logo must not exceed 2 MB'
            : 'Invalid logo upload',
      });
    }

    return next(error);
  });
}

// GET /api/settings/logo
// Any authenticated user can retrieve logo metadata.
router.get('/', asyncHandler(async (_req, res) => {
  const logo = await getLogoMetadata();

  res.json({
    exists: Boolean(logo),
    url: logo ? '/api/settings/logo/file' : null,
    updatedAt: logo?.updatedAt ?? null,
  });
}));

// GET /api/settings/logo/file
// Authenticated image retrieval for bills and invoices.
router.get('/file', asyncHandler(async (_req, res) => {
  const logo = await getLogoMetadata();

  if (!logo) {
    return res.status(404).json({ error: 'Business logo not found' });
  }

  try {
    const image = await readFile(join(LOGO_DIR, logo.filename));

    res.setHeader('Content-Type', logo.mimeType);
    res.setHeader('Content-Length', image.length);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    return res.send(image);
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return res.status(404).json({ error: 'Business logo file not found' });
    }

    throw error;
  }
}));

// POST /api/settings/logo
// Admin and superadmin only.
router.post(
  '/',
  authorize('settings:edit'),
  handleLogoUpload,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a logo image' });
    }

    const validated = isValidLogo(req.file.buffer);

    if (!validated) {
      return res.status(400).json({
        error: 'Only valid PNG, JPEG, and WebP images are accepted',
      });
    }

    const previousLogo = await getLogoMetadata();

    const filename = `${randomUUID()}.${validated.extension}`;
    const newFilePath = join(LOGO_DIR, filename);

    const metadata: LogoMetadata = {
      filename,
      mimeType: validated.mimeType,
      size: req.file.size,
      updatedAt: new Date().toISOString(),
    };

    await mkdir(LOGO_DIR, {
      recursive: true,
      mode: 0o750,
    });

    await writeFile(newFilePath, req.file.buffer, {
      flag: 'wx',
      mode: 0o640,
    });

    try {
      await prisma.$transaction(async (tx) => {
        await tx.appSetting.upsert({
          where: { key: 'business_logo' },
          create: {
            key: 'business_logo',
            value: { ...metadata },
            updatedBy: req.user!.id,
          },
          update: {
            value: { ...metadata },
            updatedBy: req.user!.id,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: req.user!.id,
            action: 'settings.business_logo_uploaded',
            entityType: 'app_setting',
            details: {
              mimeType: metadata.mimeType,
              size: metadata.size,
              filename: metadata.filename,
            },
          },
        });
      });
    } catch (error) {
      await removeFile(filename);
      throw error;
    }

    if (previousLogo && previousLogo.filename !== filename) {
      await removeFile(previousLogo.filename);
    }

    return res.status(201).json({
      message: 'Business logo uploaded successfully',
      exists: true,
      url: '/api/settings/logo/file',
      updatedAt: metadata.updatedAt,
    });
  }),
);

// DELETE /api/settings/logo
// Admin and superadmin only.
router.delete(
  '/',
  authorize('settings:edit'),
  asyncHandler(async (req, res) => {
    const logo = await getLogoMetadata();

    if (!logo) {
      return res.status(404).json({ error: 'Business logo not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.appSetting.deleteMany({
        where: { key: 'business_logo' },
      });

      await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'settings.business_logo_deleted',
          entityType: 'app_setting',
          details: {
            filename: logo.filename,
          },
        },
      });
    });

    await removeFile(logo.filename);

    return res.json({
      message: 'Business logo removed successfully',
      exists: false,
    });
  }),
);

export default router;
