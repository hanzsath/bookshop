# SS0 — Database schema review

**Method:** Prisma schema and checked-in migration inspection only. No `DATABASE_URL` read, DB connection, production query, EXPLAIN, or migration execution. Production schema may differ from repository source.

## Findings

### SS0-DB-01 — Student identifiers are strings; barcode is not unique
- **Severity:** High
- **Evidence:** `backend/prisma/schema.prisma:26-46`: `Student.studentNumber` is `VarChar(50)`, `barcode` nullable `VarChar(100)`, and `fullName` `VarChar(200)`. Unique constraint is `(companyId, studentNumber)` only. No barcode index appears in the model. `backend/prisma/migrations/20261114160000_student_barcode/migration.sql:3-8` originally added unique `(company_id, barcode)`; later `20261119120000_allow_duplicate_student_barcodes/migration.sql:3-5` drops it.
- **Impact:** Duplicate barcode values are allowed within a company and across companies. Nullable barcode is supported. Student number uniqueness is per company, not global. Null/empty handling: Prisma allows null; student creation trims and requires a nonempty barcode (`backend/src/modules/students/routes.ts:22-26`); update allows null or trimmed empty (`:39-43,300-304`) which persists empty as null.
- **Recommendation:** Search exact textual identifiers without numeric conversion. Preserve leading zeros and alphanumeric values. Return all duplicate matches with company and student distinguishing fields; require explicit selection.
- **Approval:** No schema change proposed; implementation needs owner approval.

### SS0-DB-02 — Sales have requested fields and explicit relations
- **Severity:** Informational
- **Evidence:** `backend/prisma/schema.prisma:228-255`: Sale has globally unique `saleNumber` (`VarChar(40)`), company/student/creator UUIDs, status `VarChar(20)` default `draft`, subtotal/packingCharge/grandTotal `Decimal(12,2)`, `completedAt`, `voidedAt`, `voidedBy`, `voidReason`, `createdAt`, and relations to Company, Student, User creator/voider, SaleItem and Payment. `SaleItem` and `Payment` fields/relations at `:258-288`.
- **Impact:** Expected result/detail fields are source-representable. Student's company and Sale.companyId are separate relations; schema does not declare a composite FK enforcing they refer to the same company. Application write code must preserve this invariant.
- **Recommendation:** Query explicit selected fields and verify company consistency in query/service; avoid returning sensitive notes/payment references unless needed.
- **Approval:** Implementation needs owner approval.

### SS0-DB-03 — Status vocabulary is not a Prisma enum
- **Severity:** Medium
- **Evidence:** Sale status is plain varchar (`schema.prisma:234`); `backend/src/modules/sales/routes.ts:103` accepts list filter `all|completed|void`; sales creation sets `completed` (`:274`); transaction void sets `void` (`backend/src/modules/sales/sale-transactions.ts:76-79`). Draft is the schema default and can exist, but standard creation path shown creates completed sales.
- **Impact:** User examples use `status:draft`, `completed`, and `void`; unknown statuses might be present in data and are not schema-rejected.
- **Recommendation:** Allowlist exactly `draft`, `completed`, `void` for the first release and confirm this is the complete business vocabulary before implementation. Define `status` default explicitly as all statuses unless user approves otherwise.
- **Approval:** Owner decision required for default and vocabulary.

### SS0-DB-04 — Financial and time fields support exact source-level filtering
- **Severity:** Medium
- **Evidence:** Monetary Sale fields are `Decimal(12,2)`; Student/Company/Sale/permission/audit timestamps use PostgreSQL `Timestamptz` in `schema.prisma` lines cited above. `frontend/src/components/GlobalSearch.tsx:329-332` formats date in `Asia/Colombo`.
- **Impact:** Amount filters must parse decimal strings to integer cents or `Prisma.Decimal`, never JS floating point. Date filters should be calendar dates in Asia/Colombo translated to inclusive-start/exclusive-next-day UTC instants; timestamptz retains absolute instants. Runtime DB/session timezone and actual production configuration are unverified.
- **Recommendation:** Define date range semantics and timezone explicitly in API contract; serialize decimals as strings.
- **Approval:** Owner approval for behavior contract.

### SS0-DB-05 — Existing indexes favor company/date and student/date access
- **Severity:** Medium
- **Evidence:** Sale indexes: `(companyId, createdAt DESC)`, `(studentId, createdAt DESC)`, and `status` (`schema.prisma:252-254`). Student indexes: `(companyId, studentNumber)` unique, `fullName`, `companyId` (`:43-45`). Barcode and sale monetary fields have no declared indexes. Company code is unique (`:12`). Username unique is in User model (`:161`); sale number unique (`:230`). AuditLog only createdAt DESC (`:389`). Permission/user/company composite keys/indexes at `:138-155,496-512`.
- **Impact:** Exact student number and sale number have usable uniqueness; exact barcode and amount scans may be costly, especially globally. No measured latency is available.
- **Recommendation:** Start with bounded, selective queries; use schema-native exact equality and avoid varchar-to-number casts. Capture approved staging metrics before proposing indexes.
- **Approval:** Any migration/index needs explicit owner approval.

### SS0-DB-06 — Related audit and access models are available but not a search-history store
- **Severity:** Informational
- **Evidence:** `AuditLog` fields and `createdAt` index in `schema.prisma:378-390`; Role/PermissionDefinition/UserPermissionAssignment at `:101-155`; UserCompany and UserCompanyPermission at `:487-512`; User fields include passwordHash and relation graph at `:158-186`.
- **Impact:** Audit history can be read through existing mechanisms, but a new search-history or search-audit feature would write persistent data. User password hashes are unrelated and must never enter search projections.
- **Recommendation:** Keep Smart Search read-only. Do not persist query history or add audit writes in SS0; defer any such feature for separate approval.
- **Approval:** Any new persistent logging requires explicit approval.

## Schema-change conclusion

The proposed first-release search predicates and compact read-only detail can be expressed using current Prisma models/relations. **No schema change is required by source inspection.** Numeric barcode range semantics cannot be safely expressed as numeric ordering over varchar identifiers without ambiguity (leading zeroes, alpha values, invalid casts); recommend treating range as lexicographic only if explicitly approved, otherwise reject range for mixed-format barcode values and require digits-only while documenting lexical comparison. No migration or index is authorized in SS0.
