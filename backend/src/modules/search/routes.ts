import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate, type AuthRequest } from '../../middleware/authenticate.js';
import { authorizeCompany } from '../../middleware/authorize-company.js';
import { validate } from '../../middleware/validate.js';
import { headerInvoiceSearchPartialWhere, headerInvoiceSearchWhere, planHeaderInvoiceSearchPage } from './header-invoice-search.js';
import { authorizeRole } from '../../middleware/authorize-role.js';
import { createSmartSearchRouter } from './smart-search-router.js';
import { createSmartSearchService } from './smart-search-service.js';
import { createPrismaSmartSearchRepository } from './smart-search-prisma-repository.js';
import { createSmartSearchDetailService } from './smart-search-detail-service.js';
import { createPrismaSmartSearchDetailRepository } from './smart-search-detail-prisma-repository.js';

const router = Router();
router.use(authenticate);

router.use('/smart', createSmartSearchRouter({
  authenticate,
  authorizeSuperadmin: authorizeRole('superadmin'),
  service: createSmartSearchService(createPrismaSmartSearchRepository(prisma)),
  detailService: createSmartSearchDetailService(createPrismaSmartSearchDetailRepository(prisma)),
}));

const QuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  companyId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
});

router.get(
  '/',
  validate(QuerySchema, 'query'),
  authorizeCompany('students:view', (req) => (req.query as any).companyId),
  asyncHandler(async (req, res) => {
    const { q, companyId, limit, offset } = QuerySchema.parse(req.query);

    if ((req as AuthRequest).user!.role === 'viewer') {
      const exactWhere = headerInvoiceSearchWhere(companyId, q);
      const partialWhere = headerInvoiceSearchPartialWhere(companyId, q);
      const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
      const [exactTotal, partialTotal] = await Promise.all([
        prisma.sale.count({ where: exactWhere }),
        prisma.sale.count({ where: partialWhere }),
      ]);
      const page = planHeaderInvoiceSearchPage(exactTotal, partialTotal, offset, limit);
      const exactSales = page.exactTake > 0
        ? await prisma.sale.findMany({
            where: exactWhere,
            skip: page.exactSkip,
            take: page.exactTake,
            orderBy,
            include: { student: { select: { studentNumber: true, barcode: true } } },
          })
        : [];
      const partialSales = page.partialTake > 0
        ? await prisma.sale.findMany({
            where: partialWhere,
            skip: page.partialSkip,
            take: page.partialTake,
            orderBy,
            include: { student: { select: { studentNumber: true, barcode: true } } },
          })
        : [];
      const sales = [...exactSales, ...partialSales];
      return res.json({
        sales: sales.map((sale) => ({
          kind: 'sale' as const,
          id: sale.id,
          saleNumber: sale.saleNumber,
          grandTotal: sale.grandTotal.toString(),
          status: sale.status,
          createdAt: sale.completedAt ?? sale.createdAt,
          student: sale.student,
        })),
        total: page.total,
        hasMore: page.hasMore,
        truncated: page.truncated,
      });
    }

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
