# SS2 — Security review

**Scope:** Source review and isolated mocked tests only. Findings below do not claim production or database validation.

| ID | Severity | Evidence | Impact | Recommendation/status |
|---|---|---|---|---|
| SS2-SEC-01 | High | `backend/src/modules/search/smart-search-router.ts` uses existing `authenticate` then `authorizeSuperadmin`; `routes.ts` supplies `authorizeRole('superadmin')`; service independently checks role. | Client role spoofing and company grants cannot authorize API use. | Implemented; tests verify all denials occur before repository call. |
| SS2-SEC-02 | High | `smart-search-prisma-repository.ts` uses fixed `Prisma.sql` templates and bound values; dynamic identifier columns are a two-value TypeScript union inserted with static `Prisma.raw`. | User input is data, not SQL syntax. | Implemented; SQL shape/bind tests cover malicious values and numeric ranges. |
| SS2-SEC-03 | High | `numericRange` requires digits using a PostgreSQL regex and compares normalized string lengths/`C` collation; there is no cast. | Prevents invalid-cast errors and integer overflow for long identifier text. | Implemented and mocked; actual PostgreSQL collation/operator behavior still requires isolated DB verification. |
| SS2-SEC-04 | High | Sales predicates constrain company ID and student company relation; explicit company values resolve dynamically, with no fallback when unknown. | Reduces cross-company scope mistakes. | Implemented; cross-company repository behavior remains unverified against real schema/data. |
| SS2-SEC-05 | Medium | Route strict Zod schema and SS1 parser bounds; max page 1000, limit 100; read-only transaction statement timeout. | Limits parser abuse and result size; offset does not exceed 99,900. | Implemented. Rate limiting was not found in inspected app source; deployment control is unverified. |
| SS2-SEC-06 | Medium | App middleware in `backend/src/app.ts` applies `Cache-Control: no-store`; errors pass global handler. | Reduces browser/shared-cache leakage and suppresses raw DB error response. | Implemented at app source. No app boot test was run because middleware can access persistence. |
| SS2-SEC-07 | Medium | GET query places search terms in URL; repo `deployment/Caddyfile` has no access log directive and Express source showed no request-target logger. | Other proxies, hosting logs, APM or infrastructure may retain query text. | Runtime configuration unverified. Review production logging and consider POST or query redaction before deployment; no proxy edits made. |
| SS2-SEC-08 | Medium | Existing `authenticate` in `backend/src/middleware/authenticate.ts` looks up session/user and role; source path contains read operations only. App maintenance middleware reads settings. | App-level smoke tests could connect to persistent storage even though search itself is read-only. | No app startup occurred. Session source inspection did not identify automatic persistence updates; runtime behavior remains unverified. |
| SS2-SEC-09 | Low | Search projections include student name, barcode/student number, company, sale metadata, and creator username/display name. They exclude password hash, email, session, payments, items and audit detail. | Limits exposure, but personal data is still returned to Superadmin. | Implemented; detail routes must reauthorize per record in later UI integration. |
| SS2-SEC-10 | Medium | Exact/partial global company searches and unindexed barcode/amount conditions may scan; read-only query has fixed timeout but no source rate limiter. | High-volume queries could consume DB resources. | Defer load/performance validation to an approved non-production environment. No `EXPLAIN` or DB query executed. |

## Authorization and lifecycle

The endpoint runs existing session authentication and exact role authorization before schema parsing or search execution. No client-supplied role or user identifier is accepted. Unauthorized tests prove the mocked repository is not invoked. Existing session resolution performs reads; middleware behavior could not be exercised without app persistence, so it remains source-inspected rather than runtime-verified. No search history or persistent audit record is added.

## Read-only/query safety

Search page SQL runs in a read-only transaction. `SET TRANSACTION READ ONLY` and static local `statement_timeout` control transaction execution; all search predicates and pagination values are bound. Company resolution uses Prisma SELECTs. No SQL fragments come from parsed command text. Error response details exclude stack and database message for unexpected errors.

## Remaining deployment checks

Before production exposure, separately approve and verify real session role freshness, database behavior/collation and query plan, actual reverse-proxy query logging, rate limits, request timeouts and deployment route wiring. Do not treat mocked tests as production readiness. No such checks, API calls or DB connections occurred in SS2.
