export interface DetailPageRequest { page: number; limit: number }
export interface SaleDetailRequest { role: string; saleId: string; itemPage: number; itemLimit: number; activityPage: number; activityLimit: number }
export interface StudentDetailRequest { role: string; studentId: string; page: number; limit: number }
const MAX_DETAIL_PAGE = 100;

export interface DetailCompany { id: string; code: string; name: string }
export interface DetailPerson { username: string; displayName: string }
export interface DetailStudentIdentity { id: string; studentNumber: string; barcode: string | null; fullName: string }
export interface DetailSaleRecord {
  id: string; saleNumber: string; status: string; subtotal: unknown; packingCharge: unknown; grandTotal: unknown;
  createdAt: Date; completedAt: Date | null; voidedAt: Date | null; voidReason: string | null;
  company: DetailCompany; student: DetailStudentIdentity & { isActive: boolean; createdAt: Date; company: DetailCompany };
  createdBy: DetailPerson; voidedBy: DetailPerson | null;
}
export interface DetailItemRecord { id: string; skuSnapshot: string; quantity: number; unitPrice: unknown; lineTotal: unknown; item: { nameEn: string } | null }
export interface DetailActivityRecord { id: string; action: string; createdAt: Date; user: DetailPerson | null }
export interface DetailStudentRecord {
  id: string; student: DetailStudentIdentity; company: DetailCompany; isActive: boolean; createdAt: Date;
}
export interface DetailStudentSale { id: string; saleNumber: string; status: string; grandTotal: unknown; createdBy: DetailPerson; createdAt: Date }

export class SmartSearchDetailError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) { super(message); this.name = 'SmartSearchDetailError'; }
}

export interface SmartSearchDetailRepository {
  findSale(id: string): Promise<DetailSaleRecord | null>;
  findSaleItems(id: string, page: DetailPageRequest): Promise<{ rows: DetailItemRecord[]; hasMore: boolean }>;
  findSaleActivity(id: string, page: DetailPageRequest): Promise<{ rows: DetailActivityRecord[]; hasMore: boolean }>;
  findStudent(id: string): Promise<DetailStudentRecord | null>;
  findStudentSales(id: string, companyId: string, page: DetailPageRequest): Promise<{ rows: DetailStudentSale[]; hasMore: boolean }>;
}

function pageIsValid(page: number, limit: number, maxLimit: number): boolean {
  return Number.isInteger(page) && page >= 1 && page <= MAX_DETAIL_PAGE && Number.isInteger(limit) && limit >= 1 && limit <= maxLimit;
}
function requireSuperadmin(role: string): void {
  if (role !== 'superadmin') throw new SmartSearchDetailError('Forbidden.', 403, 'FORBIDDEN');
}
function decimal(value: unknown): string {
  if (value && typeof value === 'object' && 'toFixed' in value && typeof value.toFixed === 'function') return value.toFixed(2);
  const text = String(value);
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  return match ? `${match[1]}.${(match[2] ?? '').padEnd(2, '0')}` : text;
}

const ACTIVITY_DESCRIPTIONS: Record<string, string> = {
  'sale.created': 'Sale created',
  'sale.updated': 'Sale edited',
  'sale.voided': 'Sale voided',
};

export function createSmartSearchDetailService(repository: SmartSearchDetailRepository) {
  return {
    async sale(request: SaleDetailRequest) {
      requireSuperadmin(request.role);
      if (!pageIsValid(request.itemPage, request.itemLimit, 100) || !pageIsValid(request.activityPage, request.activityLimit, 50)) {
        throw new SmartSearchDetailError('Invalid detail pagination.', 400, 'INVALID_PAGINATION');
      }
      const sale = await repository.findSale(request.saleId);
      if (!sale) throw new SmartSearchDetailError('Sale not found.', 404, 'RECORD_NOT_FOUND');
      const [items, activity] = await Promise.all([
        repository.findSaleItems(sale.id, { page: request.itemPage, limit: request.itemLimit }),
        repository.findSaleActivity(sale.id, { page: request.activityPage, limit: request.activityLimit }),
      ]);
      return {
        type: 'sale' as const, id: sale.id, saleNumber: sale.saleNumber,
        company: sale.company, status: sale.status,
        student: sale.student,
        amounts: { subtotal: decimal(sale.subtotal), packingCharge: decimal(sale.packingCharge), grandTotal: decimal(sale.grandTotal) },
        createdBy: sale.createdBy, createdAt: sale.createdAt,
        completedAt: sale.completedAt, voidedAt: sale.voidedAt,
        voidedBy: sale.voidedBy, voidReason: sale.voidReason,
        items: { records: items.rows.map((item) => ({
          id: item.id, sku: item.skuSnapshot, quantity: item.quantity,
          unitPrice: decimal(item.unitPrice), lineTotal: decimal(item.lineTotal),
          currentItemName: item.item?.nameEn ?? null,
        })), hasMore: items.hasMore, page: request.itemPage, limit: request.itemLimit },
        activity: { records: activity.rows.filter((event) => ACTIVITY_DESCRIPTIONS[event.action]).map((event) => ({
          id: event.id, type: event.action, description: ACTIVITY_DESCRIPTIONS[event.action],
          createdAt: event.createdAt, actor: event.user,
        })), hasMore: activity.hasMore, page: request.activityPage, limit: request.activityLimit },
      };
    },
    async student(request: StudentDetailRequest) {
      requireSuperadmin(request.role);
      if (!pageIsValid(request.page, request.limit, 100)) throw new SmartSearchDetailError('Invalid detail pagination.', 400, 'INVALID_PAGINATION');
      const student = await repository.findStudent(request.studentId);
      if (!student) throw new SmartSearchDetailError('Student not found.', 404, 'RECORD_NOT_FOUND');
      const sales = await repository.findStudentSales(student.id, student.company.id, { page: request.page, limit: request.limit });
      return {
        type: 'student' as const, id: student.id, student: student.student,
        company: student.company, isActive: student.isActive, registeredAt: student.createdAt,
        sales: { records: sales.rows.map((sale) => ({
          id: sale.id, saleNumber: sale.saleNumber, status: sale.status,
          grandTotal: decimal(sale.grandTotal), createdBy: sale.createdBy, createdAt: sale.createdAt,
        })), hasMore: sales.hasMore, page: request.page, limit: request.limit },
      };
    },
  };
}
