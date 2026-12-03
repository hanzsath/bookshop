# SS0 — Proposed implementation roadmap

**Current phase: SS6.1 complete at source and local Git level; no deployment.** SS5/SS6.1 remain undeployed, production is documented as SS4.1. Preserve ordinary behavior and deployment backups throughout.

## SS0 — Architecture, security and UI/UX audit
- **Scope:** Source/schema/test/design inspection; requirements, risks, API/UI proposal and roadmap.
- **Dependencies:** Read-only repository access.
- **Expected files:** `docs/smart-search/00-current-architecture-audit.md` through `08-implementation-roadmap.md`.
- **Acceptance:** Nine documents exist; verified evidence distinguished from assumptions; no app source or DB changes; working-tree status reported.
- **Security:** No DB/API/network access, no secrets exposed.
- **Testing:** No tests run; source checks only.
- **Rollback:** Remove only these new docs if owner requests; preserve unrelated changes.
- **Approval:** Completed under user request.

## SS1 — Search command specification and architecture foundation
- **Scope:** Resolve open semantics, approve grammar, define typed AST, query service interfaces and threat model; no production DB access.
- **Dependencies:** Owner approval of ambiguities in `04-command-specification.md`, `05-api-design-proposal.md`.
- **Expected files:** `backend/src/modules/search/smart-search-{types,limits,command-registry,mode,parser}.ts`, `backend/tests/smart-search-parser.test.ts`, and `docs/smart-search/09-ss1-command-contract.md`, `10-ss1-parser-architecture.md`, `11-ss1-verification.md`.
- **Acceptance:** **Complete.** Deterministic grammar, parser, role-aware pure mode detector, typed errors/filters, command metadata, 16 database-free tests passing, backend typecheck passing; ordinary search unchanged.
- **Security:** Strict limits, field allowlist, no dynamic SQL, parser fuzz/bounds tests.
- **Testing:** Database-free only.
- **Rollback:** Revert isolated new files; no schema/app behavior changes expected.
- **Approval:** SS1 authorized and completed; SS2 was subsequently authorized and is source-complete.

## SS2 — Superadmin-only backend search API
- **Scope:** **Source implementation complete.** Added `GET /api/search/smart`, bounded service and parameterized, read-only Prisma repository. Investigation commands return a structured 501 until SS5.
- **Dependencies:** SS1 acceptance; SS2 implementation was explicitly approved. Production/database verification remains separately pending approval.
- **Expected files:** `backend/src/modules/search/{routes,smart-search-date,smart-search-prisma-repository,smart-search-router,smart-search-service}.ts` and three isolated test modules. Existing ordinary search handler is unchanged. The router retains its existing auth middleware; the nested smart router's authentication middleware safely recognizes the already-authenticated request.
- **Acceptance:** **Source-level acceptance met:** authenticated Superadmins allowed; other roles denied before repository access; ordinary `/api/search` implementation unchanged; typed filters and limited projections; pagination and fixed query structure.
- **Security:** Current session role; Zod request validation; app-level no-store; read-only transactions; exact Decimal values; parameterized predicates; bounded page size/offset; no persistence or search history. Infrastructure logging and rate limits remain unverified outside the repository.
- **Testing:** 41 database-free cases pass across SS1 parser, SS2 service, router and query-safety modules; backend TypeScript check passes. No app startup or database connection used.
- **Rollback:** Remove the `/smart` mount and new SS2 modules; keep the prior `/api/search` handler intact; no schema or migration changes.
- **Approval:** SS2 source implementation authorized and completed. Any real database/API, staging or production verification requires separate explicit approval.

## SS3 — Modern global search bar and command palette
- **Scope:** **Source implementation complete.** Modernized existing global search UI and added Superadmin-only command suggestions, chips, explicit Smart Search submission, response rendering, errors and pagination.
- **Dependencies:** SS2 API contract; SS3 explicitly authorized by owner request.
- **Actual files:** `frontend/src/components/GlobalSearch.tsx`, new separate `GlobalSearch.css`, `Header.tsx` mobile Ctrl/Cmd+K support, new `frontend/src/lib/smart-search-ui.ts`; updated targeted tests. No unrelated pages changed.
- **Acceptance:** Source level: plain input retains existing `/search` route, company ID, role-specific limits, 220ms debounce, Viewer pagination, result navigation and stale-request cancellation. Recognized commands only use `/search/smart` for `superadmin`, by explicit submission. Cross-company sales remain summaries; same-active-company sale can use the existing detail route. No active company changes.
- **Security/accessibility:** Backend authorization remains authoritative; non-Superadmin suggestions and Smart API calls are suppressed. Private state clears on identity/role changes. Accessible combobox, labelled dialog, listboxes, keyboard support, status announcements, focus indicators, IME handling, reduced motion and responsive CSS are implemented.
- **Testing:** 43 focused database-free tests passed across new Smart Search helper tests and existing global-search, cancellation, header-navigation and responsive/accessibility suites. Frontend `tsc --noEmit` passed. No browser-rendered preview was run because app providers can issue API calls at startup.
- **Limitations:** No React DOM interaction harness exists in this frontend test setup; component behavior is covered through pure utility tests and source-contract checks. No visual browser acceptance. Cross-company detail and investigation queries remain deferred to SS4/SS5.
- **Rollback:** Revert the isolated GlobalSearch/Header integration, stylesheet, UI utility and associated tests; preserve SS0–SS2 files and existing ordinary search behavior.
- **Approval:** SS3 source implementation authorized and completed. SS4 requires explicit owner approval.

## SS4 — Cross-company record details and navigation
- **Scope:** **Source implementation complete.** Added Superadmin-only read-only sale and student detail endpoints and a bounded detail panel inside the existing Smart Search palette.
- **Dependencies:** SS2 IDs/API; SS3 palette. SS4 was explicitly authorized by owner request.
- **Actual files:** New `backend/src/modules/search/smart-search-detail-service.ts`, `smart-search-detail-prisma-repository.ts`, and `backend/tests/smart-search-detail.test.ts`; updated `smart-search-router.ts` and `routes.ts`. New `frontend/src/components/SmartSearchDetail.tsx` and separate CSS; updated `GlobalSearch.tsx` and the Smart Search UI test contract. Added docs `19`–`22`.
- **Acceptance:** Source level: Smart Search sale/student rows open by stable UUID in the same palette; query, loaded results, pagination, and active company are retained; ordinary result navigation remains unchanged. Detail API derives company from stored records and has explicit allowlists, bounded pages, exact decimal strings, and Colombo timestamp presentation.
- **Security:** Existing session auth and exact Superadmin middleware run before repository reads; queries use explicit Prisma selects in read-only transactions; no active company change, writes, raw audit payloads, or browser storage.
- **Testing:** 7 database-free backend detail/router/repository tests passed. 6 focused frontend test files passed. Frontend and backend TypeScript checks passed. No app startup, database/API request, or browser preview.
- **Limitations:** Current catalog item name only (schema has no historical item-name snapshot); no historic activity completeness guarantee; audit `entityId` lacks a source index; proxy/access logging and runtime query performance unverified.
- **Rollback:** Remove the dedicated detail routes/service/repository and detail panel component; restore Smart Search rows to non-navigating summaries. Preserve ordinary search behavior and all SS0–SS3 work.
- **Approval:** SS4 source implementation authorized and completed. Database/runtime/production verification and SS5 require separate explicit approval.

## SS4.1 — Controlled build, deployment, and owner acceptance
- **Scope:** **Build and controlled deployment complete; acceptance pending.** Staged the existing backend/frontend package builds, retained timestamped artifact backups and checksums, replaced only the two existing `dist` directories, and restarted only the verified `bookshop-api` and `bookshop-web` PM2 processes.
- **Dependencies:** SS0–SS4 source acceptance and explicit deployment approval; owner granted this phase. Production API/database checks were excluded.
- **Actual files/artifacts:** Backup at `.deployment-backups/ss4.1-20261203T091107Z/`; live artifacts are `backend/dist` and `frontend/dist`; rollback copies are adjacent `dist.pre-ss41-20261203T091107Z` directories. Documentation is `docs/smart-search/23-ss4.1-deployment-verification.md`.
- **Acceptance:** Backend and frontend builds, 52 selected backend tests, 49 focused frontend tests, TypeScript checks, and diff check passed. Both Bookshop PM2 processes are online with one expected restart increment each. Manual owner acceptance is not complete.
- **Security/database:** No direct production DB connection/query, app data write, login, migration, seed, environment change, service outside Bookshop, or production request was performed by the deployment operator. Startup source inspection found no startup writer; incoming user traffic was not instrumented. Manual authentication itself writes session/last-login/audit records, so automated login validation remains excluded.
- **Rollback:** Restore the timestamped backend/frontend artifacts and restart only `bookshop-api` and `bookshop-web`, using the commands in `23-ss4.1-deployment-verification.md`.
- **Approval:** Deployment/restart was explicitly authorized and completed. Manual owner acceptance is pending. Any automated authenticated verification that writes session, last-login, or audit data requires separate approval. SS5 requires explicit owner approval.

## SS5 — Duplicate and missing record investigation
- **Scope:** **Source implementation complete.** Implemented `duplicate:barcode`, `duplicate:student`, `missing:sale`, and `missing:barcode` through the existing `/api/search/smart` path. Added bounded group/member pagination and palette integration.
- **Dependencies:** SS0–SS4 source contracts; owner approved SS5. No schema/index change.
- **Actual files:** Updated `backend/src/modules/search/{smart-search-service,smart-search-prisma-repository,smart-search-router}.ts`; new `backend/tests/smart-search-investigation-query.test.ts`; updated backend service/router tests; updated `frontend/src/{lib/smart-search-ui.ts,components/GlobalSearch.tsx,components/GlobalSearch.css}` and UI tests; narrowly updated `.gitignore`; added docs `24`–`27`.
- **Acceptance:** Database-free mocked query/service/router/UI tests pass; duplicate barcode grouped by exact stored barcode and distinct student ID; completed sales grouped by company/student; active missing students use company-correlated NOT EXISTS; missing barcodes include null/whitespace; all groups/members bounded and deterministically ordered.
- **Security:** Existing router authorization and service Superadmin guard remain. All investigation repository paths use fixed parameterized SQL in read-only transactions; explicit result fields; no persistent history or writes.
- **Testing:** 56 focused backend tests and 50 focused frontend tests pass; both TypeScript checks and `git diff --check` pass. SQL execution, browser visual acceptance, production query performance, and DB state remain unverified.
- **Rollback:** Remove investigation dispatch/repository methods and command palette group rendering/suggestions; preserve prior Smart Search and ordinary search paths. No schema or deployment rollback is needed.
- **Approval:** SS5 source work explicitly approved and complete. Production/database verification and deployment require separate explicit approval.

## SS6 — Security, accessibility and regression verification
- **Scope:** **Source-level audit complete.** Reviewed SS0–SS5 implementation, authorization, SQL construction, financial/date handling, investigation semantics, frontend request lifecycle, logging/privacy and accessibility source. Ran selected mocked tests and staging-only builds.
- **Dependencies:** SS2–SS5 source complete; owner authorized SS6. No production service or database access was used.
- **Actual files:** `docs/smart-search/28-ss6-final-security-audit.md` through `32-ss6-release-readiness.md`, this roadmap update, and one focused regression assertion in `frontend/tests/smart-search-ui.test.mjs`. No production application logic changed.
- **Acceptance:** Source review and database-free tests completed. The SS6-UI-001 keyboard issue and medium-level source concerns were approved for narrow SS6.1 remediation. No browser or physical scanner acceptance was possible.
- **Security:** No Critical or High source finding confirmed. Superadmin authorization precedes repository access; query SQL is parameterized and read-only with bounded page values and transaction timeouts. SS6 findings and runtime limitations are recorded in docs `28`–`32`.
- **Testing:** See SS6.1 verification for corrected suite counts and builds. No browser executable or browser test DOM package was available.
- **Rollback:** SS6 added only documents, a test assertion and isolated `/tmp` build artifacts. Preserve all prior SS0–SS5 source and the SS4.1 deployment backups; no production artifact rollback is applicable.
- **Approval:** SS6 source audit complete. SS6.1 remediation was separately approved. Actual DB/runtime checks, SS5 deployment and SS7 require separate approval.

## SS6.1 — Final remediation and local Git repository management
- **Scope:** **Source remediation, verification and local commit organization complete.** Fixed autocomplete Enter selection, cleared privileged results on pagination authorization failures, capped combined investigation members at 500, clarified case-sensitive exact barcode matching with C collation, and suppressed Smart Search error messages/stacks from application logs while retaining safe diagnostics.
- **Dependencies:** SS6 findings; owner explicitly approved narrow fixes, database-free verification, staging builds and local commits.
- **Actual files:** Smart Search service/repository, global search/helper, error handler, focused backend/frontend tests, SS1/SS5/SS6 documentation and the SS6.1 docs `33`–`35`; no schema/migration or proxy configuration changes.
- **Acceptance:** 97 backend and 54 frontend database-free checks pass; both TypeScript checks and isolated staged builds pass. Intended Smart Search work and documentation are committed locally; backups remain ignored. No push/deploy/restart.
- **Security:** Explicit C-collation equality preserves barcode case/leading zeroes; response member budget is application-enforced; Superadmin authorization remains unchanged; actual PostgreSQL collation and reverse-proxy logging remain runtime questions.
- **Testing:** Actual counts and build hashes are in `34-ss6.1-verification.md`.
- **Rollback:** Local Git commits can be reverted normally before any release; do not alter deployment artifacts/backups. No database rollback applies.
- **Approval:** SS6.1 local commits authorized and complete. SS7 and any deploy/restart/push are not authorized.

## SS7.1 — Controlled read-only PostgreSQL runtime verification
- **Status:** Runtime checks completed under the owner's explicit read-only database approval; deployment remains unstarted and requires a separate approval after findings review.
- **Actual artifact:** `docs/smart-search/36a-ss7-runtime-database-verification.md` records database identity, read-only controls, source-query execution, plans, aggregate timings, schema/index observations, logging limits and owner decisions.
- **Result:** Financial, exact identifier, company, status/date, duplicate barcode, missing-sale, detail, bounded pagination and response-cap queries executed without SQL errors or timeouts. No production API request or write occurred. A medium correctness finding remains: PostgreSQL's actual POSIX regex omits some whitespace values that application `.trim()` treats as blank; aggregate counts found no current affected rows.
- **Security:** The configured database account has write grants, so verification explicitly enforced read-only transactions. One initial metadata probe and one company-resolution instrumentation probe ended as read-only SELECT commits rather than ROLLBACK; no write occurred. This deviation is documented. Authentication, runtime role enforcement and upstream query logging remain unverified.
- **Performance:** Plans and one-time per-query latency observations are source/runtime evidence for current small table statistics only. No `EXPLAIN ANALYZE`, load test, index change, or claim about future scale.
- **Dependencies:** Owner decision on `SS7.1-COR-001`; approval of any source remediation; review of read-only transaction procedure deviation; later runtime authorization/logging checks and manual browser acceptance as approved.
- **Acceptance:** The verification document is locally committed. SS7 deployment is **blocked pending owner review**; no production artifact, service, schema, or database record changed.
- **Approval:** SS7.1 read-only database verification is complete. Deployment/restart remains a separate explicit owner approval.

## SS7 — Controlled deployment and owner acceptance
- **Status:** Not started. The previous SS7 deployment approval is held at the runtime findings gate; the SS7.1 report recommends no deployment until owner review and a separate explicit go-ahead.
- **Dependencies:** Resolve or explicitly accept SS7.1-COR-001; review the transaction-procedure deviation; approve remaining runtime authorization/logging checks or accept them as deferred; approve deployment separately.
- **Expected files:** Deployment verification and owner acceptance documentation only, plus the already authorized release procedure.
- **Acceptance:** Owner confirms behavior, scope, metrics and rollback readiness; deployment success observed through approved channels; owner acceptance checklist completed.
- **Security:** Confirm no secrets/results in telemetry and independently verify server authorization.
- **Testing:** Approved pre/post-deployment smoke plan; authenticated production requests only with separate approval for possible session/audit writes.
- **Rollback:** Restore the verified predeployment artifacts and restart only approved Bookshop services per the existing rollback record.
- **Approval:** Separate explicit deployment approval required after SS7.1 findings review.
