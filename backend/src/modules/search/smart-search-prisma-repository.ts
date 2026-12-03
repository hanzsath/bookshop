import { Prisma, type PrismaClient } from '@prisma/client';
import type { SearchFilter } from './smart-search-types.js';
import type { InvestigationGroup, InvestigationPage, SearchPage, SmartCompany, SmartSearchCriteria, SmartSearchRecord, SmartSearchRepository } from './smart-search-service.js';

type NumericIdentifierColumn = 'st.barcode' | 'st.student_number';

function numericRange(column: NumericIdentifierColumn, minValue: string, maxValue: string): Prisma.Sql {
  const min = minValue.replace(/^0+(?=\d)/, '');
  const max = maxValue.replace(/^0+(?=\d)/, '');
  const field = Prisma.raw(column);
  const normalized = (sql: Prisma.Sql) => Prisma.sql`CASE WHEN ltrim(${sql}, '0') = '' THEN '0' ELSE ltrim(${sql}, '0') END`;
  const value = normalized(field);
  const lower = normalized(Prisma.sql`${min}`);
  const upper = normalized(Prisma.sql`${max}`);
  return Prisma.sql`
    ${field} IS NOT NULL AND ${field} ~ '^[0-9]+$'
    AND (length(${value}) > length(${lower}) OR (length(${value}) = length(${lower}) AND ${value} COLLATE "C" >= ${lower} COLLATE "C"))
    AND (length(${value}) < length(${upper}) OR (length(${value}) = length(${upper}) AND ${value} COLLATE "C" <= ${upper} COLLATE "C"))`;
}

function cents(value: string): bigint {
  const [whole, fraction] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction);
}

function decimalFromCents(value: bigint): Prisma.Decimal {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  return new Prisma.Decimal(`${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`);
}

function saleFilter(filter: SearchFilter): Prisma.Sql | null {
  switch (filter.kind) {
    case 'amount': {
      const field = Prisma.sql`s.grand_total`;
      if (filter.operator === 'exact') return Prisma.sql`${field} = ${new Prisma.Decimal(filter.value)}`;
      if (filter.operator === 'range') return Prisma.sql`${field} >= ${new Prisma.Decimal(filter.min)} AND ${field} <= ${new Prisma.Decimal(filter.max)}`;
      const center = cents(filter.value);
      const tolerance = cents(filter.tolerance);
      return Prisma.sql`${field} >= ${decimalFromCents(center - tolerance)} AND ${field} <= ${decimalFromCents(center + tolerance)}`;
    }
    case 'subtotal': {
      const field = Prisma.sql`s.subtotal`;
      if (filter.operator === 'exact') return Prisma.sql`${field} = ${new Prisma.Decimal(filter.value)}`;
      return Prisma.sql`${field} >= ${new Prisma.Decimal(filter.min)} AND ${field} <= ${new Prisma.Decimal(filter.max)}`;
    }
    case 'packing': return Prisma.sql`s.packing_charge = ${new Prisma.Decimal(filter.value)}`;
    case 'barcode': return filter.operator === 'exact'
      ? Prisma.sql`st.barcode COLLATE "C" = ${filter.value} COLLATE "C"`
      : numericRange('st.barcode', filter.min, filter.max);
    case 'student': return filter.operator === 'exact'
      ? Prisma.sql`lower(st.student_number) = lower(${filter.value})`
      : numericRange('st.student_number', filter.min, filter.max);
    case 'name': return Prisma.sql`strpos(lower(st.full_name), lower(${filter.value})) > 0`;
    case 'bill': return Prisma.sql`lower(s.sale_number) = lower(${filter.value})`;
    case 'seller': return Prisma.sql`lower(u.username) = lower(${filter.value})`;
    case 'status': return filter.value === 'all' ? null : Prisma.sql`s.status = ${filter.value}`;
    case 'date': return Prisma.sql`s.created_at >= ${new Date(filter.start)} AND s.created_at < ${new Date(filter.endExclusive)}`;
    case 'company': case 'duplicate': case 'missing': return null;
  }
}

function studentFilter(filter: SearchFilter): Prisma.Sql | null {
  switch (filter.kind) {
    case 'barcode': return filter.operator === 'exact'
      ? Prisma.sql`st.barcode COLLATE "C" = ${filter.value} COLLATE "C"`
      : numericRange('st.barcode', filter.min, filter.max);
    case 'student': return filter.operator === 'exact'
      ? Prisma.sql`lower(st.student_number) = lower(${filter.value})`
      : numericRange('st.student_number', filter.min, filter.max);
    case 'name': return Prisma.sql`strpos(lower(st.full_name), lower(${filter.value})) > 0`;
    default: return null;
  }
}

function companyScope(criteria: SmartSearchCriteria, field: 's.company_id' | 'st.company_id'): Prisma.Sql[] {
  if (!criteria.companyIds) return [];
  const ids = criteria.companyIds.map((id) => Prisma.sql`${id}::uuid`);
  return [ids.length ? Prisma.sql`${Prisma.raw(field)} IN (${Prisma.join(ids)})` : Prisma.sql`FALSE`];
}

function salesWhere(criteria: SmartSearchCriteria): Prisma.Sql {
  const clauses = [
    ...companyScope(criteria, 's.company_id'),
    Prisma.sql`st.company_id = s.company_id`,
    ...criteria.filters.map(saleFilter).filter((clause): clause is Prisma.Sql => clause !== null),
  ];
  return Prisma.sql`WHERE ${Prisma.join(clauses, ' AND ')}`;
}

function studentsWhere(criteria: SmartSearchCriteria): Prisma.Sql {
  const clauses = [
    ...companyScope(criteria, 'st.company_id'),
    ...criteria.filters.map(studentFilter).filter((clause): clause is Prisma.Sql => clause !== null),
  ];
  return Prisma.sql`WHERE ${Prisma.join(clauses, ' AND ')}`;
}

function pagination(criteria: SmartSearchCriteria) {
  return Prisma.sql`LIMIT ${criteria.limit + 1} OFFSET ${criteria.offset}`;
}

function pageResult(rows: SmartSearchRecord[], limit: number): SearchPage {
  return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
}

interface SaleProjectionRow {
  id: string; saleNumber: string; status: string; subtotal: string; packingCharge: string;
  grandTotal: string; createdAt: Date; completedAt: Date | null;
  companyId: string; companyCode: string; companyName: string;
  studentId: string; barcode: string | null; studentNumber: string; fullName: string;
  creatorUsername: string; creatorDisplayName: string;
}

interface StudentProjectionRow {
  id: string; barcode: string | null; studentNumber: string; fullName: string;
  companyId: string; companyCode: string; companyName: string;
}

function projectSale(row: SaleProjectionRow): SmartSearchRecord {
  return {
    type: 'sale', id: row.id, saleNumber: row.saleNumber,
    company: { id: row.companyId, code: row.companyCode, name: row.companyName },
    student: { id: row.studentId, barcode: row.barcode, studentNumber: row.studentNumber, fullName: row.fullName },
    amounts: { subtotal: row.subtotal, packingCharge: row.packingCharge, grandTotal: row.grandTotal },
    status: row.status,
    createdBy: { username: row.creatorUsername, displayName: row.creatorDisplayName },
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function projectStudent(row: StudentProjectionRow): SmartSearchRecord {
  return {
    type: 'student', id: row.id,
    company: { id: row.companyId, code: row.companyCode, name: row.companyName },
    student: { id: row.id, barcode: row.barcode, studentNumber: row.studentNumber, fullName: row.fullName },
  };
}

export function createPrismaSmartSearchRepository(prisma: PrismaClient): SmartSearchRepository {
  async function readOnly<T>(query: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SET TRANSACTION READ ONLY`);
      await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout = '5000ms'`);
      return query(tx);
    }, { maxWait: 2_000, timeout: 8_000 });
  }
  function investigationScope(criteria: SmartSearchCriteria, alias: 'st' | 's'): Prisma.Sql[] {
    const companyColumn = alias === 'st' ? 'st.company_id' : 's.company_id';
    const clauses = companyScope(criteria, companyColumn as 'st.company_id' | 's.company_id');
    const name = criteria.filters.find((filter) => filter.kind === 'name');
    if (name?.kind === 'name') clauses.push(Prisma.sql`strpos(lower(st.full_name), lower(${name.value})) > 0`);
    return clauses;
  }
  async function investigate(criteria: SmartSearchCriteria, filter: Extract<SearchFilter, { kind: 'duplicate' | 'missing' }>, memberPage: number, memberLimit: number, groupId?: string): Promise<InvestigationPage> {
    const offset = (memberPage - 1) * memberLimit;
    const groupOffset = groupId ? 0 : criteria.offset;
    const groupsLimit = groupId ? 1 : criteria.limit + 1;
    let rows: Array<Record<string, unknown>>;
    if (filter.kind === 'duplicate' && filter.target === 'barcode') {
      const scope = investigationScope(criteria, 'st');
      const predicates = [...scope, Prisma.sql`st.barcode IS NOT NULL`, Prisma.sql`st.barcode !~ '^[[:space:]]*$'`];
      if (groupId) predicates.push(Prisma.sql`st.barcode COLLATE "C" = ${groupId} COLLATE "C"`);
      const where = predicates.length ? Prisma.sql`WHERE ${Prisma.join(predicates, ' AND ')}` : Prisma.empty;
      rows = await readOnly((tx) => tx.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
        WITH filtered AS (
          SELECT st.id, st.barcode, st.student_number, st.full_name, st.is_active, st.company_id, c.code AS company_code, c.name AS company_name
          FROM students st JOIN companies c ON c.id = st.company_id ${where}
        ), grouped AS (
          SELECT barcode COLLATE "C" AS barcode, COUNT(DISTINCT id)::int AS record_count, COUNT(DISTINCT company_id)::int AS company_count
          FROM filtered GROUP BY barcode COLLATE "C" HAVING COUNT(DISTINCT id) > 1
        ), page AS (
          SELECT * FROM grouped ORDER BY barcode COLLATE "C" ASC LIMIT ${groupsLimit} OFFSET ${groupOffset}
        )
        SELECT p.barcode AS "groupId", p.barcode AS barcode, p.record_count AS "recordCount", p.company_count AS "companyCount",
          (SELECT COUNT(*)::int FROM filtered f WHERE f.barcode COLLATE "C" = p.barcode COLLATE "C") AS "memberCount",
          COALESCE((SELECT jsonb_agg(to_jsonb(m)) FROM (
            SELECT id, student_number AS "studentNumber", full_name AS "fullName", is_active AS "isActive",
              company_id AS "companyId", company_code AS "companyCode", company_name AS "companyName", barcode
            FROM filtered f WHERE f.barcode COLLATE "C" = p.barcode COLLATE "C"
            ORDER BY company_code COLLATE "C", student_number COLLATE "C", id
            LIMIT ${memberLimit + 1} OFFSET ${offset}
          ) m), '[]'::jsonb) AS members
        FROM page p ORDER BY p.barcode COLLATE "C" ASC`));
    } else if (filter.kind === 'duplicate' && filter.target === 'student') {
      const scope = investigationScope(criteria, 's');
      if (groupId) {
        const parts = groupId.split(':');
        if (parts.length !== 2) return { groups: [], hasMore: false };
        scope.push(Prisma.sql`s.company_id = ${parts[0]}::uuid AND s.student_id = ${parts[1]}::uuid`);
      }
      const where = Prisma.sql`WHERE ${Prisma.join([Prisma.sql`s.status = 'completed'`, ...scope], ' AND ')}`;
      rows = await readOnly((tx) => tx.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
        WITH completed AS (
          SELECT s.id AS sale_id, s.sale_number, s.grand_total::text AS grand_total, s.created_at,
            u.username, u.display_name, st.id AS student_id, st.student_number, st.barcode, st.full_name, st.is_active,
            c.id AS company_id, c.code AS company_code, c.name AS company_name, s.company_id AS sale_company_id
          FROM sales s JOIN students st ON st.id = s.student_id AND st.company_id = s.company_id
          JOIN companies c ON c.id = s.company_id JOIN users u ON u.id = s.created_by ${where}
        ), grouped AS (
          SELECT company_id, student_id, student_number, barcode, full_name, is_active, company_code, company_name,
            COUNT(*)::int AS sale_count FROM completed GROUP BY company_id, student_id, student_number, barcode, full_name, is_active, company_code, company_name HAVING COUNT(*) > 1
        ), page AS (
          SELECT * FROM grouped ORDER BY company_code COLLATE "C", student_number COLLATE "C", student_id
          LIMIT ${groupsLimit} OFFSET ${groupOffset}
        )
        SELECT p.company_id || ':' || p.student_id AS "groupId", p.sale_count AS "saleCount",
          jsonb_build_object('id',p.student_id,'studentNumber',p.student_number,'barcode',p.barcode,'fullName',p.full_name,'isActive',p.is_active,
            'company',jsonb_build_object('id',p.company_id,'code',p.company_code,'name',p.company_name)) AS student,
          COALESCE((SELECT jsonb_agg(to_jsonb(m)) FROM (
            SELECT sale_id AS id, sale_number AS "saleNumber", grand_total AS "grandTotal", created_at AS "createdAt",
              jsonb_build_object('username',username,'displayName',display_name) AS "createdBy"
            FROM completed c WHERE c.company_id=p.company_id AND c.student_id=p.student_id
            ORDER BY created_at DESC, sale_id DESC LIMIT ${memberLimit + 1} OFFSET ${offset}
          ) m), '[]'::jsonb) AS members
        FROM page p ORDER BY p.company_code COLLATE "C", p.student_number COLLATE "C", p.student_id`));
    } else {
      const target = filter.kind === 'missing' ? filter.target : null;
      if (!target) return { groups: [], hasMore: false };
      const scope = investigationScope(criteria, 'st');
      scope.push(Prisma.sql`st.is_active = TRUE`);
      if (groupId) scope.push(Prisma.sql`st.id = ${groupId}::uuid`);
      if (target === 'sale') scope.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM sales completed WHERE completed.student_id=st.id AND completed.company_id=st.company_id AND completed.status='completed')`);
      else scope.push(Prisma.sql`(st.barcode IS NULL OR st.barcode ~ '^[[:space:]]*$')`);
      const where = Prisma.sql`WHERE ${Prisma.join(scope, ' AND ')}`;
      rows = await readOnly((tx) => tx.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
        SELECT st.id AS "groupId", st.id, st.student_number AS "studentNumber", st.barcode, st.full_name AS "fullName",
          st.is_active AS "isActive", st.created_at AS "registeredAt", c.id AS "companyId", c.code AS "companyCode", c.name AS "companyName",
          CASE WHEN ${target} = 'sale' THEN (
            SELECT CASE WHEN COUNT(*)=0 THEN 'noSales'
              WHEN COUNT(*) FILTER (WHERE s.status='draft') > 0 AND COUNT(*) FILTER (WHERE s.status='void') > 0 THEN 'draftAndVoided'
              WHEN COUNT(*) FILTER (WHERE s.status='draft') > 0 THEN 'draftOnly'
              WHEN COUNT(*) FILTER (WHERE s.status='void') > 0 THEN 'voidedOnly' ELSE 'otherSales' END
            FROM sales s WHERE s.student_id=st.id AND s.company_id=st.company_id
          ) ELSE 'missing' END AS "saleState"
        FROM students st JOIN companies c ON c.id=st.company_id ${where}
        ORDER BY c.code COLLATE "C", st.student_number COLLATE "C", st.id
        LIMIT ${groupsLimit} OFFSET ${groupOffset}`));
    }
    const hasMore = !groupId && rows.length > criteria.limit;
    const selected = rows.slice(0, criteria.limit);
    const groups: InvestigationGroup[] = selected.map((row) => {
      const members = Array.isArray(row.members) ? row.members as Record<string, unknown>[] : [row];
      const count = Number(row.memberCount ?? (filter.kind === 'duplicate' && filter.target === 'student' ? row.saleCount : 1));
      const category = filter.kind === 'duplicate'
        ? filter.target === 'barcode' ? 'duplicateBarcode' : 'multipleCompletedSales'
        : filter.target === 'sale' ? 'missingSale' : 'missingBarcode';
      const summary = category === 'duplicateBarcode'
        ? { barcode: row.barcode, recordCount: row.recordCount, companyCount: row.companyCount }
        : category === 'multipleCompletedSales'
          ? { student: row.student, completedSaleCount: row.saleCount }
          : { student: row, ...(category === 'missingSale' ? { saleState: row.saleState } : {}) };
      return {
        id: String(row.groupId), category,
        title: category === 'multipleCompletedSales' ? 'Multiple completed sales' : category === 'missingSale' ? 'Students without completed sales' : category === 'missingBarcode' ? 'Missing barcodes' : 'Duplicate barcode',
        summary,
        members: members.slice(0, memberLimit),
        memberPagination: { page: memberPage, limit: memberLimit, hasMore: members.length > memberLimit || (category === 'duplicateBarcode' && count > offset + memberLimit) || (category === 'multipleCompletedSales' && count > offset + memberLimit) },
      };
    });
    return { groups, hasMore };
  }
  return {
    async findCompanyByExactCode(value): Promise<SmartCompany[]> {
      return prisma.company.findMany({ where: { code: { equals: value, mode: 'insensitive' } }, select: { id: true, code: true, name: true, isActive: true }, take: 2, orderBy: [{ code: 'asc' }, { id: 'asc' }] });
    },
    async findCompaniesByExactName(value): Promise<SmartCompany[]> {
      return prisma.company.findMany({ where: { name: { equals: value, mode: 'insensitive' } }, select: { id: true, code: true, name: true, isActive: true }, take: 2, orderBy: [{ code: 'asc' }, { id: 'asc' }] });
    },
    async findCompaniesByPartial(value): Promise<SmartCompany[]> {
      return prisma.company.findMany({ where: { OR: [{ code: { contains: value, mode: 'insensitive' } }, { name: { contains: value, mode: 'insensitive' } }] }, select: { id: true, code: true, name: true, isActive: true }, take: 2, orderBy: [{ code: 'asc' }, { id: 'asc' }] });
    },
    async searchSales(criteria): Promise<SearchPage> {
      const rows = await readOnly((tx) => tx.$queryRaw<SaleProjectionRow[]>(Prisma.sql`
        SELECT s.id, s.sale_number AS "saleNumber", s.status,
          s.subtotal::text AS subtotal, s.packing_charge::text AS "packingCharge",
          s.grand_total::text AS "grandTotal", s.created_at AS "createdAt",
          s.completed_at AS "completedAt", c.id AS "companyId", c.code AS "companyCode",
          c.name AS "companyName", st.id AS "studentId", st.barcode,
          st.student_number AS "studentNumber", st.full_name AS "fullName",
          u.username AS "creatorUsername", u.display_name AS "creatorDisplayName"
        FROM sales s
        INNER JOIN students st ON st.id = s.student_id
        INNER JOIN companies c ON c.id = s.company_id
        INNER JOIN users u ON u.id = s.created_by
        ${salesWhere(criteria)}
        ORDER BY s.created_at DESC, s.id DESC
        ${pagination(criteria)}`));
      return pageResult(rows.map(projectSale), criteria.limit);
    },
    async searchStudents(criteria): Promise<SearchPage> {
      const rows = await readOnly((tx) => tx.$queryRaw<StudentProjectionRow[]>(Prisma.sql`
        SELECT st.id, st.barcode, st.student_number AS "studentNumber",
          st.full_name AS "fullName", st.company_id AS "companyId",
          c.code AS "companyCode", c.name AS "companyName"
        FROM students st
        INNER JOIN companies c ON c.id = st.company_id
        ${studentsWhere(criteria)}
        ORDER BY st.student_number COLLATE "C" ASC, st.id ASC
        ${pagination(criteria)}`));
      return pageResult(rows.map(projectStudent), criteria.limit);
    },
    investigate,
  };
}

export function buildSmartSearchSql(criteria: SmartSearchCriteria, category: 'sales' | 'students'): Prisma.Sql {
  return category === 'sales'
    ? Prisma.sql`SELECT s.id FROM sales s INNER JOIN students st ON st.id = s.student_id INNER JOIN companies c ON c.id = s.company_id INNER JOIN users u ON u.id = s.created_by ${salesWhere(criteria)} ORDER BY s.created_at DESC, s.id DESC ${pagination(criteria)}`
    : Prisma.sql`SELECT st.id FROM students st INNER JOIN companies c ON c.id = st.company_id ${studentsWhere(criteria)} ORDER BY st.student_number COLLATE "C" ASC, st.id ASC ${pagination(criteria)}`;
}
