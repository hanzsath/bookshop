import { Router } from 'express';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();

router.use(authenticate);

// GET /api/other-invoices/items
// Returns active items for Others Billing, regardless of student billing eligibility.
router.get(
  '/items',
  authorize('other-invoices:create'),
  async (req, res) => {
    try {
      const q = typeof req.query.q === 'string'
        ? req.query.q.trim()
        : '';

      const items = await prisma.item.findMany({
        where: {
          isActive: true,
          ...(q
            ? {
                OR: [
                  { sku: { contains: q, mode: 'insensitive' } },
                  { nameEn: { contains: q, mode: 'insensitive' } },
                  { nameSi: { contains: q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          sku: true,
          nameEn: true,
          nameSi: true,
          sellingPrice: true,
          marketPrice: true,
          inventory: {
            select: {
              quantity: true,
            },
          },
        },
        orderBy: {
          nameSi: 'asc',
        },
        take: 500,
      });

      res.json(
        items.map((item) => ({
          id: item.id,
          sku: item.sku,
          nameEn: item.nameEn,
          nameSi: item.nameSi,
          sellingPrice: item.sellingPrice,
          marketPrice: item.marketPrice,
          stockQuantity: item.inventory?.quantity ?? null,
        })),
      );
    } catch (error) {
      console.error('Failed to load Others Billing items:', error);
      res.status(500).json({
        message: 'Failed to load items for Others Billing',
      });
    }
  },
);

export default router;
