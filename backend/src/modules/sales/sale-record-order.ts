import { Prisma } from '@prisma/client';

export type SaleRecordOrderFilters = {
  companyId: string;
  studentId?: string;
  status: string;
  limit: number;
  offset: number;
};

/** Builds the ID page in student-number order before sales are loaded with relations. */
export function saleRecordOrderQuery(filters: SaleRecordOrderFilters): Prisma.Sql {
  return Prisma.sql`
    SELECT s.id
    FROM sales s
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.company_id = ${filters.companyId}::uuid
      AND (${filters.studentId ?? null}::uuid IS NULL OR s.student_id = ${filters.studentId ?? null}::uuid)
      AND (${filters.status} = 'all' OR s.status = ${filters.status})
    ORDER BY
      CASE
        WHEN st.student_number ~ '^[0-9]+$' THEN 0
        WHEN st.student_number IS NULL THEN 2
        ELSE 1
      END ASC,
      CASE WHEN st.student_number ~ '^[0-9]+$' THEN st.student_number::numeric END ASC NULLS LAST,
      st.student_number COLLATE "C" ASC NULLS LAST,
      s.created_at ASC,
      s.id ASC
    LIMIT ${filters.limit}
    OFFSET ${filters.offset}
  `;
}

/** Numeric values sort first; other values sort lexically, and missing values last. */
export function compareStudentNumbers(
  left: string | null | undefined,
  right: string | null | undefined,
): number {
  const leftNumber = numericStudentNumber(left);
  const rightNumber = numericStudentNumber(right);
  if (leftNumber !== null && rightNumber !== null) return leftNumber < rightNumber ? -1 : leftNumber > rightNumber ? 1 : 0;
  if (leftNumber !== null) return -1;
  if (rightNumber !== null) return 1;
  if (left == null) return right == null ? 0 : 1;
  if (right == null) return -1;
  return left < right ? -1 : left > right ? 1 : 0;
}

function numericStudentNumber(value: string | null | undefined): bigint | null {
  return value != null && /^[0-9]+$/.test(value) ? BigInt(value) : null;
}
