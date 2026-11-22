import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizeCompany } from '../../middleware/authorize-company.js';
import { validate } from '../../middleware/validate.js';
import { headerInvoiceSearchWhere } from './header-invoice-search.js';

const router = Router();
router.use(authenticate);

const QuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  companyId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

router.get(
  '/',
  validate(QuerySchema, 'query'),
  authorizeCompany('students:view', (req) => (req.query as any).companyId),
  asyncHandler(async (req, res) => {
    const { q, companyId, limit } = QuerySchema.parse(req.query);

    // Global header search resolves only exact student identifiers, then
    // returns matching regular sale/bill records within the authorized company.
    const sales = await prisma.sale.findMany({
      where: headerInvoiceSearchWhere(companyId, q),
      take: limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            studentNumber: true,
            barcode: true,
            company: { select: { code: true, name: true } },
          },
        },
      },
    });

    res.json({
      sales: sales.map((sale) => ({
        kind: 'sale' as const,
        id: sale.id,
        saleNumber: sale.saleNumber,
        grandTotal: Number(sale.grandTotal),
        status: sale.status,
        createdAt: sale.completedAt ?? sale.createdAt,
        student: sale.student,
      })),
    });
  }),
);

export default router;
