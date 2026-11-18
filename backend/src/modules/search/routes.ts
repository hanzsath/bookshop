import { Router } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizeCompany } from '../../middleware/authorize-company.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
router.use(authenticate);

const QuerySchema = z.object({
  q: z.string().min(1).max(100),
  companyId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

router.get(
  '/',
  validate(QuerySchema, 'query'),
  authorizeCompany('students:view', (req) =>
    (req.query as any).companyId
  ),
  asyncHandler(async (req, res) => {
    const { q, companyId, limit } = req.query as any;

    // Both searches are restricted to the authorized company.
    const studentWhere: any = {
      isActive: true,
      OR: [
        { studentNumber: { contains: q, mode: 'insensitive' } },
        { fullName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { email: { contains: q, mode: 'insensitive' } },
      ],
    };
    studentWhere.companyId = companyId;

    // Sale search — by invoice number OR by the student's name/number
    const saleWhere: any = {
      OR: [
        { saleNumber: { contains: q, mode: 'insensitive' } },
        { student: { studentNumber: { contains: q, mode: 'insensitive' } } },
        { student: { fullName: { contains: q, mode: 'insensitive' } } },
      ],
    };
    saleWhere.companyId = companyId;

    const [students, sales] = await Promise.all([
      prisma.student.findMany({
        where: studentWhere,
        take: limit,
        orderBy: { fullName: 'asc' },
        include: { company: { select: { code: true, name: true } } },
      }),
      prisma.sale.findMany({
        where: saleWhere,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              studentNumber: true,
              company: { select: { code: true, name: true } },
            },
          },
        },
      }),
    ]);

    res.json({
      students: students.map((s) => ({
        kind: 'student' as const,
        id: s.id,
        fullName: s.fullName,
        studentNumber: s.studentNumber,
        phone: s.phone,
        company: s.company,
      })),
      sales: sales.map((s) => ({
        kind: 'sale' as const,
        id: s.id,
        saleNumber: s.saleNumber,
        grandTotal: Number(s.grandTotal),
        status: s.status,
        createdAt: s.createdAt,
        student: s.student,
      })),
    });
  })
);

export default router;
