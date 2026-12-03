# SS4 — Security review

Status: source review and mocked checks complete; runtime verification remains pending.

| ID | Severity | Evidence | Impact | Implemented control / recommendation | Approval |
|---|---|---|---|---|---|
| SS4-SEC-01 | High | `backend/src/modules/search/smart-search-router.ts`; `backend/src/modules/search/routes.ts`; `backend/src/middleware/authorize-role.ts` | A guessed UUID could otherwise disclose a cross-company record. | Dedicated detail routes run the existing session authenticator and exact `superadmin` role middleware before validation or repository calls. Mock tests verify non-Superadmin roles do not invoke detail services. | No further approval for this authorized source implementation. |
| SS4-SEC-02 | High | `backend/src/modules/search/smart-search-detail-prisma-repository.ts`; `backend/prisma/schema.prisma` (`Sale`, `Student`, `SaleItem`, `AuditLog`) | Broad relation includes could reveal PII, authentication data, costs, or raw audit details. | Explicit field selects omit contact fields, notes, password hashes, payment data, costs, market prices, and audit `details`. Fixed activity descriptions prevent payload injection into the UI. | No schema change required. |
| SS4-SEC-03 | Medium | `backend/src/modules/search/smart-search-router.ts`; `backend/src/modules/search/smart-search-detail-prisma-repository.ts` | Client-supplied company IDs could widen or misdirect reads. | No company parameter is accepted. Strict query schemas reject unknown keys. Company is derived from the stored record; student sale reads use the stored student company ID. | None. |
| SS4-SEC-04 | Medium | `backend/src/modules/search/smart-search-detail-prisma-repository.ts` | Oversized item/history/student-sale collections could consume memory or time. | Each page uses `take = limit + 1`, stable ordering, page cap 100, a read-only transaction, and fixed statement/transaction timeouts. | Production timing remains pending approval. |
| SS4-SEC-05 | Medium | `frontend/src/components/SmartSearchDetail.tsx`; `frontend/src/components/GlobalSearch.tsx` | Late responses or changed roles could leave another record's privileged details visible. | Detail fetches use AbortController and request sequence checks. Selection clears on identity/role changes; 401/403 clears detail while paging. Data is not persisted in browser storage. | None. |
| SS4-SEC-06 | Low | `backend/src/app.ts`; `backend/src/middleware/authenticate.ts`; `backend/src/middleware/error-handler.ts` | Sensitive responses or request details might be cached/logged. | API responses globally use `no-store`; detail router also sets `private, no-store`. Auth middleware reads a session and does not update it. The error handler returns generic 500 responses and sanitizes log fields. | Server/proxy access-log behavior is not visible in repository source and needs deployment-owner verification before rollout. |
| SS4-SEC-07 | Medium | `backend/src/app.ts`; `backend/src/modules/search/smart-search-router.ts` | Repeated authorized detail reads could add load; no application rate-limit middleware was found in the inspected source. | Page sizes, page number, query target, read-only transactions and statement timeouts bound each request. Confirm the deployment edge has appropriate request rate controls before rollout; no persistent rate-limit infrastructure was added. | Deployment configuration review requires approval. |

## Additional controls and limits

- UUID path IDs are parsed by Zod; the ID is the authoritative unique record selector, never barcode or student number.
- Detail records are selected only after the backend Superadmin guard; frontend visibility is not an authorization boundary.
- No SQL is constructed from user input. The only raw database operations in this repository are fixed, parameter-free transaction settings (`READ ONLY`, fixed timeout).
- Financial values are emitted as decimal strings; no JavaScript number arithmetic or total recalculation occurs.
- Activity queries select no JSON payload and return only known sale event types.
- The Prisma schema declares no `AuditLog.entityId` index; bounded history queries may require a scan. Actual database indexes can differ from source schema and remain unverified. No index is added. Performance impact must be evaluated only in an explicitly approved non-production environment.
- No application-level rate limiter was found in `backend/src`; external edge rate limits were not inspected.
- Session authentication performs a session lookup. Source inspection found no persistent session refresh/update in `authenticate`; exact database/runtime behavior remains unverified.
- Existing application middleware can consult maintenance settings, but SS4 implementation tests do not start the app or invoke that middleware.
