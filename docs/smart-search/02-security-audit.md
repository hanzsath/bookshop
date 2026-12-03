# SS0 — Security audit

**Status:** Source-level review only; no penetration test, database access, API request, or runtime authorization check performed.

## Findings

### SS0-SEC-01 — Existing company search is authenticated and permission-scoped, but is not Superadmin-only
- **Severity:** High
- **Evidence:** `backend/src/modules/search/routes.ts:10-24` applies `authenticate`, Zod query validation and `authorizeCompany('students:view', companyId)`. `backend/src/middleware/authenticate.ts:32-57` hashes the session cookie with SHA-256, loads the current user/role and checks active user/session expiry. `backend/src/middleware/authorize-role.ts:4-9` provides exact role middleware. Permission evaluator treats Superadmin as company-wide (`backend/src/lib/permission-evaluator.ts:175-180`).
- **Impact:** Frontend hiding of commands would not secure them. Current `/search` is intentionally available to authorized company viewers/users and must not be changed into an unguarded cross-company endpoint.
- **Recommendation:** Keep `/search` for existing behavior. Add a separate route protected by `authenticate` then `authorizeRole('superadmin')`; do not accept caller-supplied role/username. Re-resolve identity using current session on every request.
- **Approval:** Implementation requires owner approval.

### SS0-SEC-02 — Cross-company result access must be checked again at record open
- **Severity:** High
- **Evidence:** Existing list route uses `authorizeCompany` before querying (`backend/src/modules/sales/routes.ts:472-478`). Sale detail loads by ID and performs its own company permission check (`:866` onward; inspect full handler before implementation). `GlobalSearch` navigates to `/sales/:id` (`frontend/src/components/GlobalSearch.tsx:231-234`).
- **Impact:** Superadmin Smart Search result discovery must not change active company or grant others ID-based access. Stale or modified IDs must be denied by detail route.
- **Recommendation:** Keep record-level authorization as source of truth; cross-company opening should use existing detail route under Superadmin's existing authorization. Do not silently call `setActive` or add authorization bypass.
- **Approval:** Implementation requires owner approval.

### SS0-SEC-03 — Query building should remain typed and parameterized
- **Severity:** High
- **Evidence:** Existing identifier filters are Prisma object predicates (`backend/src/modules/search/header-invoice-search.ts:5-22`). Raw SQL elsewhere uses tagged template query helpers (e.g. `backend/src/modules/students/routes.ts:94-103` and `students/student-order.ts`).
- **Impact:** Arbitrary command-to-SQL concatenation introduces injection risk; unsafe `Prisma.raw` with user input is prohibited.
- **Recommendation:** Parse to a typed allowlisted AST; map only recognized fields/operators to Prisma predicates. If a necessary query cannot be expressed safely in Prisma, use tagged `$queryRaw` parameters and fixed SQL structure. Reject unknown keys/operators.
- **Approval:** Implementation requires owner approval.

### SS0-SEC-04 — Result projection must avoid excess personal and financial exposure
- **Severity:** High
- **Evidence:** Current header result intentionally excludes student full name in tested source (`frontend/tests/global-search.test.mjs:16-28`) for existing ordinary users. Sale includes payment references, notes and sale items in schema (`schema.prisma:238-250,258-288`); user has `passwordHash` (`:161-164`). `stripSaleInternalPricingDeep` removes internal prices from regular detail responses (`backend/src/lib/financial-response.ts:3-17`).
- **Impact:** Smart Search needs some extra fields for investigation, but broad `include` can expose unrelated PII, item costs, payment references, notes, or credential data.
- **Recommendation:** Explicit `select` only: sale id/number, permitted totals/status/timestamps, student id/name/number/barcode, company id/name/code, creator displayName/username, and void metadata when applicable. Return no password/session/token, phone/email/address, notes, payment references, item cost/market price. Use existing detail route for authorized full details.
- **Approval:** Implementation requires owner approval.

### SS0-SEC-05 — Bound parsing, query cost, and result volume
- **Severity:** High
- **Evidence:** Current search limits query length 100, limit max 30, offset max 5000 (`backend/src/modules/search/routes.ts:13-18`); global API target bound is 8 KiB (`backend/src/lib/query-bounds.ts:4-15`).
- **Impact:** Duplicate/missing searches can scan large tables. Unbounded ORs, repeated clauses, deeply nested quotes/ranges, or unlimited pages could create CPU/DB exhaustion.
- **Recommendation:** Max command text 500 chars (to allow finite filters, subject to owner approval), max 10 clauses, one clause per field, fixed allowlist, result page limit 25 and offset/cursor bound, hard cap 500 results, strict numeric/date widths, timeouts/cancellation, indexed sort. Add per-user rate limit at route layer using the project's established mechanism if present; no dedicated general rate limiter was found in the reviewed route set, so assess existing reverse-proxy controls before selecting implementation.
- **Approval:** Limits/rate controls require owner approval.

### SS0-SEC-06 — Error/logging and browser cache handling
- **Severity:** Medium
- **Evidence:** `/api` sets `Cache-Control: no-store` in `backend/src/app.ts:17-20`; route currently returns JSON. `authenticate` reports generic auth errors and does not expose token hashes in response (`authenticate.ts:35-57`).
- **Impact:** Malformed input and unauthorized requests must not echo sensitive query content into logs or expose internal Prisma errors. Results should not remain after logout, role change, or session expiry.
- **Recommendation:** Return stable generic 400/401/403/429/5xx envelopes with field-level parser guidance that does not contain record data; never log raw search terms or result payloads. Clear client state when user identity/role changes, on logout, and on 401/403. Keep no-store.
- **Approval:** Implementation requires owner approval.

### SS0-SEC-07 — Request races and scanner input need cancellation
- **Severity:** Medium
- **Evidence:** Existing `GlobalSearch` uses AbortController and request sequence IDs (`frontend/src/components/GlobalSearch.tsx:48-50,122-185`).
- **Impact:** Older queries can otherwise overwrite newer results; role/company changes can expose a prior response briefly.
- **Recommendation:** Continue to abort and ignore stale results; include identity and scope in request generation key; clear results synchronously when scope or auth changes.
- **Approval:** Implementation requires owner approval.

### SS0-SEC-08 — Search history/audit additions would persist sensitive user activity
- **Severity:** Medium
- **Evidence:** AuditLog is persistent (`schema.prisma:378-390`) and current APIs write business audit events in transaction modules.
- **Impact:** Query text may include identifiers and personal names.
- **Recommendation:** No persistent query history/logging in initial implementation. If audit requirement emerges, obtain separate approval and define redaction/retention/access rules first.
- **Approval:** Explicit owner approval required.

## Security baseline for proposed endpoint

- Exact server-side `authorizeRole('superadmin')` after session authentication.
- Strict typed AST, command/field/operator allowlists, and no dynamic SQL identifiers.
- Decimal values represented as decimal strings and normalized to cents exactly.
- Every search has bounded filters, page size and maximum result count.
- Company `all` is an explicit Smart Search scope only; normal route remains selected-company only.
- Detail route authorization is independently evaluated.
- Results are `no-store`; no persistent history; no PII/credential secrets in logs.
