import { Prisma, type PrismaClient } from '@prisma/client';
import type { DetailActivityRecord, DetailItemRecord, DetailPageRequest, DetailStudentSale, SmartSearchDetailRepository } from './smart-search-detail-service.js';

function skip(page: DetailPageRequest) { return (page.page - 1) * page.limit; }
async function bounded<T>(findMany: (args: any) => Promise<T[]>, args: Record<string, unknown>, page: DetailPageRequest) {
  const rows = await findMany({ ...args, skip: skip(page), take: page.limit + 1 });
  return { rows: rows.slice(0, page.limit), hasMore: rows.length > page.limit };
}

export function createPrismaSmartSearchDetailRepository(prisma: PrismaClient): SmartSearchDetailRepository {
  async function readOnly<T>(query: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SET TRANSACTION READ ONLY`);
      await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout = '5000ms'`);
      return query(tx);
    }, { maxWait: 2_000, timeout: 8_000 });
  }
  return {
    findSale(id) {
      return readOnly((tx) => tx.sale.findUnique({ where: { id }, select: {
        id: true, saleNumber: true, status: true, subtotal: true, packingCharge: true, grandTotal: true,
        createdAt: true, completedAt: true, voidedAt: true, voidedBy: true, voidReason: true,
        company: { select: { id: true, code: true, name: true } },
        student: { select: { id: true, studentNumber: true, barcode: true, fullName: true, isActive: true, createdAt: true, company: { select: { id: true, code: true, name: true } } } },
        creator: { select: { username: true, displayName: true } },
        voider: { select: { username: true, displayName: true } },
      } })).then((sale) => sale && ({ ...sale, createdBy: sale.creator, voidedBy: sale.voider }));
    },
    findSaleItems(id, page) {
      return readOnly((tx) => bounded<DetailItemRecord>((args) => tx.saleItem.findMany(args) as unknown as Promise<DetailItemRecord[]>, {
        where: { saleId: id }, orderBy: [{ id: 'asc' }],
        select: { id: true, skuSnapshot: true, quantity: true, unitPrice: true, lineTotal: true, item: { select: { nameEn: true } } },
      }, page));
    },
    findSaleActivity(id, page) {
      return readOnly((tx) => bounded<DetailActivityRecord>((args) => tx.auditLog.findMany(args) as unknown as Promise<DetailActivityRecord[]>, {
        where: { entityType: 'sale', entityId: id, action: { in: ['sale.created', 'sale.updated', 'sale.voided'] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, action: true, createdAt: true, user: { select: { username: true, displayName: true } } },
      }, page));
    },
    findStudent(id) {
      return readOnly((tx) => tx.student.findUnique({ where: { id }, select: {
        id: true, studentNumber: true, barcode: true, fullName: true, isActive: true, createdAt: true,
        company: { select: { id: true, code: true, name: true } },
      } })).then((student) => student && ({
        id: student.id,
        student: { id: student.id, studentNumber: student.studentNumber, barcode: student.barcode, fullName: student.fullName },
        isActive: student.isActive, createdAt: student.createdAt, company: student.company,
      }));
    },
    findStudentSales(id, companyId, page) {
      return readOnly((tx) => bounded<Omit<DetailStudentSale, 'createdBy'> & { creator: DetailStudentSale['createdBy'] }>((args) => tx.sale.findMany(args) as unknown as Promise<Array<Omit<DetailStudentSale, 'createdBy'> & { creator: DetailStudentSale['createdBy'] }>>, {
        where: { studentId: id, companyId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, saleNumber: true, status: true, grandTotal: true, createdAt: true, creator: { select: { username: true, displayName: true } } },
      }, page)).then((result) => ({ ...result, rows: result.rows.map(({ creator, ...sale }) => ({ ...sale, createdBy: creator })) }));
    },
  };
}
