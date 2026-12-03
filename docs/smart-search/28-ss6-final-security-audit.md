# SS6 Final Security Audit

**Status:** SS6 audit findings reviewed and narrowly remediated in SS6.1. No production database/API was accessed.

## Scope and evidence

Reviewed SS0–SS5 documents and source for the parser, mode detector and registry; search routes/service/repository; company resolver; date handling; detail routes/service/repository; investigation queries; frontend palette/detail; authentication/role middleware; schema/migrations; Caddy source configuration; tests and deployment backup exclusions. Evidence paths below are repository-relative. Source review does not prove PostgreSQL runtime behavior or deployed configuration.

## Findings register

### SS6-SEC-001 — Superadmin authorization and scope enforcement

- **Severity:** Informational (control verified at source level).
- **Affected paths:** `backend/src/modules/search/routes.ts`, `backend/src/modules/search/smart-search-router.ts`, `backend/src/modules/search/smart-search-service.ts`, `backend/src/middleware/authenticate.ts`, `backend/src/middleware/authorize-role.ts`.
- **Evidence:** Smart router is mounted behind session authentication; route middleware checks the authenticated Superadmin role before validation/service calls. Service methods repeat the role check before company or record repository access. Strict query schemas reject client role/company IDs. Detail records use validated authoritative UUIDs. Group expansion reparses the command, resolves companies again, and constrains group ID and resolved company scope in the repository query.
- **Reproduction/impact:** Direct unauthenticated and non-Superadmin router cases are covered by mocked tests; these requests are rejected before repository calls. Spoofed query parameters do not supply identity or company access.
- **Recommendation:** Keep route and service checks as defense in depth; verify deployed runtime behavior in the separately approved runtime plan.
- **Owner approval:** Required for live runtime verification only. **Blocks SS7:** No source blocker; runtime confirmation remains a release condition.

### SS6-SEC-002 — Read-only query boundary and SQL parameterization

- **Severity:** Informational (source controls verified; database execution unverified).
- **Affected paths:** `backend/src/modules/search/smart-search-prisma-repository.ts`, `backend/src/modules/search/smart-search-detail-prisma-repository.ts`.
- **Evidence:** Search and detail repository reads use fixed Prisma query structure and bound interpolations. The numeric identifier columns are restricted to two fixed allowlisted names and compared as normalized text; no unsafe raw SQL calls were found. Repository transactions set `READ ONLY`, set a 5-second statement timeout, and use bounded transaction wait/timeout values. No search repository writes were found.
- **Reproduction/impact:** SQL-looking search values remain data and are rejected or bound; synthetic query-safety tests pass. This does not establish actual PostgreSQL operator/collation behavior.
- **Recommendation:** Verify read-only transaction semantics and actual query plans on an approved nonproduction/production procedure before relying on database-level guarantees.
- **Owner approval:** Required for real DB verification. **Blocks SS7:** Runtime verification condition, not a confirmed source defect.

### SS6-SEC-003 — Search values in GET request targets

- **Severity:** Medium (exposure path plausible; no local logging leak established).
- **Affected paths:** `backend/src/modules/search/smart-search-router.ts`, `frontend/src/lib/smart-search-ui.ts`, `deployment/Caddyfile`, `backend/src/app.ts`, `backend/src/middleware/error-handler.ts`.
- **Evidence:** Search terms are sent in `GET /api/search/smart?q=...`. The inspected Caddyfile contains no explicit access-log directive; Express app source has no request URL logger and the error middleware logs the method plus sanitized error context, not request URL/query. `backend/tests/error-handler-privacy.test.ts` asserts a synthetic query and quoted student name are absent from application error logs. Actual PM2, Caddy, host, Cloudflare and external log settings are not present/verified here.
- **Reproduction/impact:** Student names/barcodes in query strings can be recorded by any upstream/access logger configured outside inspected files, browser history/telemetry, or diagnostics. No evidence that this currently occurs in production.
- **Recommendation:** Owner should verify actual log sinks and redaction. Consider a read-only POST search endpoint or query redaction in a separately approved change; do not log raw commands.
- **Owner approval:** Required for API/proxy changes and external log inspection. **Blocks SS7:** External logging posture still requires owner verification; application source was already query-independent and is now covered by a synthetic regression test.

### SS6-SEC-004 — Bounded pagination, but large combined group response (remediated)

- **Severity:** Medium.
- **Affected paths:** `backend/src/modules/search/smart-search-router.ts`, `backend/src/modules/search/smart-search-service.ts`, `backend/src/modules/search/smart-search-prisma-repository.ts`.
- **Evidence:** SS6.1 applies a 500-member aggregate response budget in `smart-search-service.ts`. The effective member page size is bounded by the requested group count (or 1 during group expansion), and the returned per-group `memberPagination.limit` communicates the actual bound. `backend/tests/smart-search-service.test.ts` covers max and default group page sizes.
- **Reproduction/impact:** `limit=100&memberLimit=50` now passes memberLimit 5 to the repository; `limit=25&memberLimit=50` passes 20. Group expansion retains up to 50 for one selected group. Database query lookahead can add at most one member per group before the service trims groups, but serialized response stays within 500 members.
- **Recommendation:** Keep response cap and observe actual query cost in approved runtime verification.
- **Owner approval:** SS6.1 change was authorized. **Blocks SS7:** No source blocker; query-plan measurement remains unverified.

### SS6-SEC-005 — Search-state clearing on authorization failure (remediated)

- **Severity:** Low.
- **Affected paths:** `frontend/src/components/GlobalSearch.tsx`.
- **Evidence:** `GlobalSearch.tsx` now identifies 401/403 pagination and group-expansion errors and clears Smart Search results, expanded groups and selected details. A focused frontend source regression test checks both handlers.
- **Reproduction/impact:** On authorization failure, retained privileged data is removed from component state before the safe error message is shown.
- **Recommendation:** Preserve this clearing behavior and continue clearing on identity/role changes.
- **Owner approval:** SS6.1 change was authorized. **Blocks SS7:** No source blocker.

### SS6-SEM-001 — Barcode case semantics were inconsistent/underspecified (resolved at source contract)

- **Severity:** Medium (contract ambiguity; no unauthorized access).
- **Affected paths:** `docs/smart-search/09-ss1-command-contract.md`, `backend/src/modules/search/smart-search-prisma-repository.ts`.
- **Evidence:** SS6.1 clarifies exact barcode commands as bytewise/case-sensitive under explicit PostgreSQL `COLLATE "C"` equality. Duplicate barcode grouping and group expansion use the same collation. Leading zeroes remain part of the stored string. Student number matching keeps its previous case-insensitive behavior.
- **Reproduction/impact:** Synthetic SQL-builder tests show `AbC-001` remains a bound value distinct from `abc-001`; duplicate groups and expansion compare with C collation. PostgreSQL execution and database collation configuration were not checked.
- **Recommendation:** Verify actual PostgreSQL operator/collation behavior during approved runtime checks; do not normalize stored values.
- **Owner approval:** SS6.1 semantic correction was authorized. **Blocks SS7:** Runtime verification of the deployed PostgreSQL behavior remains required.

No Critical or High source-level authorization/query vulnerability was confirmed. This is not a production penetration test.

## Authentication/session observations

`authenticate.ts` hashes the presented token and reads the session/user role. Source does not update session or audit records during authentication. The role is read on each request, so role changes should be reflected on the next request. Session expiration is checked. Smart Search responses carry private/no-store caching in the route/app path. An app-level maintenance-setting read can occur before endpoint authorization because it is general middleware; it does not execute the Smart Search repository query.

## Unverified items

- Runtime role/session behavior and query plans.
- Actual production access/request logging, retention and redaction.
- Actual database read-only privileges and runtime collation/regex whitespace behavior.
- Rate limiting and upstream request size/timeout controls beyond checked-in source.
- Whether deployed artifacts match current SS5 source (deployment documentation says SS4.1 is live and SS5 is undeployed).
