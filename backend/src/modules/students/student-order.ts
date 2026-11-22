import { Prisma } from '@prisma/client';

export interface StudentPageOrderFilters {
  companyId: string;
  q?: string;
  includeInactive: boolean;
  limit: number;
  offset: number;
}

/** Numeric-only identifiers sort numerically first; mixed identifiers follow in C lexical order. */
export function studentPageOrderQuery(filters: StudentPageOrderFilters): Prisma.Sql {
  const search = filters.q
    ? Prisma.sql`AND (
        POSITION(LOWER(${filters.q}) IN LOWER(st.student_number)) > 0
        OR POSITION(LOWER(${filters.q}) IN LOWER(COALESCE(st.barcode, ''))) > 0
        OR POSITION(LOWER(${filters.q}) IN LOWER(st.full_name)) > 0
      )`
    : Prisma.empty;
  const active = filters.includeInactive
    ? Prisma.empty
    : Prisma.sql`AND st.is_active = TRUE`;

  return Prisma.sql`
    SELECT st.id
    FROM students st
    WHERE st.company_id = ${filters.companyId}::uuid
      ${active}
      ${search}
    ORDER BY
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN 0 ELSE 1 END ASC,
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN st.student_number::numeric END ASC NULLS LAST,
      st.student_number COLLATE "C" ASC,
      st.id ASC
    LIMIT ${filters.limit}
    OFFSET ${filters.offset}
  `;
}

/** Mirrors the database ordering: integer-only values first, other identifiers lexically. */
export function compareStudentNumbers(left: string, right: string): number {
  const leftIsNumeric = /^[0-9]+$/.test(left);
  const rightIsNumeric = /^[0-9]+$/.test(right);
  if (leftIsNumeric && rightIsNumeric) {
    const a = BigInt(left);
    const b = BigInt(right);
    if (a !== b) return a < b ? -1 : 1;
  } else if (leftIsNumeric !== rightIsNumeric) {
    return leftIsNumeric ? -1 : 1;
  }
  return left < right ? -1 : left > right ? 1 : 0;
}
