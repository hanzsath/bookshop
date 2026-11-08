import { Router } from 'express';
import { prisma } from '../../config/database.js';
import { authenticate, AuthRequest } from '../../middleware/authenticate.js';
import { authorizeCompany } from '../../middleware/authorize-company.js';

const router = Router();
router.use(authenticate);

router.get(
  '/summary',
  authorizeCompany('students:view', (req) => req.query.companyId as string | undefined),
  async (req: AuthRequest, res) => {
  const companyId = req.query.companyId as string | undefined;
  if (!companyId) return res.status(400).json({ error: 'companyId required' });

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [studentCount, sales30d, lowStock, recentSales] = await Promise.all([
    prisma.student.count({ where: { companyId, isActive: true } }),
    prisma.sale.aggregate({
      where: { companyId, status: 'completed', createdAt: { gte: since } },
      _count: true,
      _sum: { grandTotal: true },
    }),
    prisma.stockAlert.count({ where: { resolvedAt: null, isRead: false } }),
    prisma.sale.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        student: { select: { fullName: true, studentNumber: true } },
      },
    }),
  ]);

  res.json({
    students: studentCount,
    salesLast30d: {
      count: sales30d._count,
      total: sales30d._sum.grandTotal ? Number(sales30d._sum.grandTotal) : 0,
    },
    lowStockAlerts: lowStock,
    recentSales,
  });
  },
);

export default router;
