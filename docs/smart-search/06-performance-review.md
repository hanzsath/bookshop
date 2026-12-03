# SS0 — Performance review

**Status:** Source-level expectations only; no database measurements, benchmarks, EXPLAIN, or production queries performed.

## Findings

### SS0-PERF-01 — Existing exact identifier query is reasonably bounded but indexes differ by field
- **Severity:** Medium
- **Evidence:** Existing header query is exact by default and bounded to 8/10/30 rows (`backend/src/modules/search/routes.ts:13-17,71-88`; UI limit at `frontend/src/components/GlobalSearch.tsx:150-153`). Student number has company-scoped unique index; barcode has no index in Prisma schema (`backend/prisma/schema.prisma:43-45`).
- **Impact:** Student-number exact lookup is expected to benefit from the composite index when company is constrained. Barcode exact lookup may scan student rows in scope. Cross-company scans can be materially more expensive. These are source expectations, not measured performance.
- **Recommendation:** Keep ordinary search active-company scoped. For Smart Search use bounded result limit and selective company/date filters; request staging measurements before any index decision.
- **Approval:** Implementation needs owner approval; index change needs separate approval.

### SS0-PERF-02 — Amount and substring filters lack declared supporting indexes
- **Severity:** Medium
- **Evidence:** Sale has no amount index; student fullName has a simple index; barcode has no index (`schema.prisma:26-45,228-254`). Existing contains predicates are present in student route (`backend/src/modules/students/routes.ts:86-91`).
- **Impact:** Exact/range amount filters and substring name filters may scan many rows. Cross-company queries raise the scan size. No production cardinalities are known.
- **Recommendation:** Require a restrictive company/date/status filter for expensive predicates or set a small hard cap and timeout. Consider trigram/compound indexes only after approved staging query plan/measurement and migration review.
- **Approval:** Indexes require explicit owner approval.

### SS0-PERF-03 — Numeric barcode conversion is unsafe and can be slow
- **Severity:** High
- **Evidence:** Barcode is nullable `VarChar(100)` (`schema.prisma:30`); duplicate barcode unique constraint was explicitly removed in migration `20261119120000_allow_duplicate_student_barcodes/migration.sql:3-5`.
- **Impact:** `CAST(barcode AS BIGINT)` can error on alpha/oversized values, collapses leading zeros (`00125` equals `125` numerically), and typically defeats a normal btree index. Invalid null/empty values also complicate conversions.
- **Recommendation:** Do not numeric-cast barcode. For v1 accept exact text only; if range is retained, constrain digits/equal width and use lexical string comparison with explicitly documented limitations. Better defer barcode range until owner approves meaning.
- **Approval:** Semantics require owner approval.

### SS0-PERF-04 — Duplicate and missing-sale scans need bounded SQL shape
- **Severity:** Medium
- **Evidence:** `Student` has relation to sales; Sale has studentId/status and student/date index (`schema.prisma:40-45,252-255`). No dedicated barcode index; no studentId/status compound index.
- **Impact:** Duplicate barcode uses grouping; students missing completed sales uses anti-join/NOT EXISTS. These may scan broad tables and are expensive across companies.
- **Recommendation:** Require explicit company scope by default; `company:all` still bounded to one page and only Superadmin. Use server-side `GROUP BY company_id, barcode` for per-company duplicates and indexed student relation anti-join. Avoid per-student N+1 queries. Add a strong date/scope predicate if benchmark shows needed. Do not execute EXPLAIN in SS0.
- **Approval:** Query/index implementation requires owner approval.

### SS0-PERF-05 — Cursor pagination is preferable for multi-filter result order
- **Severity:** Low
- **Evidence:** Existing route uses bounded `skip`/`take` offset, max offset 5000 (`routes.ts:16-17`); viewer exact+partial page planner counts all matches (`routes.ts:31-35`, helper `header-invoice-search.ts:29-54`).
- **Impact:** High offsets and repeated total counts can become costly. Multi-category results complicate offset semantics.
- **Recommendation:** Prefer stable keyset cursor `(createdAt,id)` for sales and `(companyId,studentNumber,id)` for students; return `hasMore` and capped count rather than unbounded exact totals where possible. If exact total requested, bound it and test query cost.
- **Approval:** API behavior requires owner approval.

## Expected feasibility by predicate

- Exact barcode: easy Prisma equality; index absent. Use company scope and limit.
- Student number: easy exact equality; company unique index exists.
- Sale number: unique index exists.
- Decimal exact/range: Prisma Decimal predicates, but no amount index in declared schema.
- Company code exact: unique index; company name substring likely scan.
- Seller username: username unique then filter sales creator; Sale.createdBy has no declared index.
- Date/status: status index and company/date index exist; date field queries can be bounded by company.
- Numeric barcode/student range: no cast; text semantics only as specified, preserving zeros.
- Duplicate barcode: aggregate by textual barcode and company scope; null/empty excluded.
- Multiple completed sales: group by studentId with status completed.
- Missing completed sale: relation `none` filter for status completed or fixed parameterized `NOT EXISTS`.

All items above are schema/source-level reasoning only. Runtime cost remains unknown pending approved non-production measurement.
