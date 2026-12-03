# SS6 Regression Verification

All tests used mocked repositories or synthetic source-level fixtures. No production database, production API, app startup, or persistent data was accessed or modified.

## Backend tests

SS6 previously reported 97 backend cases, but a recount of the listed modules showed 91. SS6.1 reran the same 14 database-free modules and added the logging privacy test: **97 individual cases passed across 15 test modules; zero failed.**

Coverage included parser/mode, Smart Search service and company scope, router authorization/schema, SQL query safety, investigation query semantics and group revalidation, detail projections, authentication/role middleware, ordinary search regression, company assignments, student identity, pagination and auth rules.

The focused files were:

- `backend/tests/smart-search-parser.test.ts`
- `backend/tests/smart-search-service.test.ts`
- `backend/tests/smart-search-router.test.ts`
- `backend/tests/smart-search-query-safety.test.ts`
- `backend/tests/smart-search-investigation-query.test.ts`
- `backend/tests/smart-search-detail.test.ts`
- `backend/tests/authorize-role.test.ts`
- `backend/tests/authenticate.test.ts`
- `backend/tests/header-invoice-search.test.ts`
- `backend/tests/company-assignments.test.ts`
- `backend/tests/student-identity.test.ts`
- `backend/tests/pagination.test.ts`
- `backend/tests/auth-rules.test.ts`
- `backend/tests/auth-security.test.ts`
- `backend/tests/error-handler-privacy.test.ts`

## Frontend tests

SS6 initially reported 51 frontend checks; that count matched the six listed files. After adding focused keyboard and authorization-state assertions, **54 individual cases passed across six focused files; zero failed.**

SS6-UI-001 is fixed: Enter now accepts a visible suggestion before it can submit, and exact completed suggestions are hidden so the next deliberate Enter submits. Tab, arrow navigation, IME handling, scanner ordinary input, quoted clauses, authorization-state clearing and no-premature-request behavior have focused regression assertions.

Focused files:

- `frontend/tests/global-search.test.mjs` — 5 passed.
- `frontend/tests/smart-search-ui.test.mjs` — 21 passed.
- `frontend/tests/smart-search-detail.test.mjs` — 6 passed.
- `frontend/tests/api-cancellation.test.mjs` — 8 passed.
- `frontend/tests/header-navigation.test.mjs` — 8 passed.
- `frontend/tests/responsive-accessibility.test.mjs` — 6 passed.

## SS6.1 backend additions

- Barcode equality and duplicate grouping now use explicit C collation, with synthetic tests confirming case variants remain distinct and leading zeroes are preserved.
- Investigation service caps the aggregate group-member page to 500 rows, communicates the effective member page size, and preserves up to 50 members for single-group expansion. Tests cover a 100-group and default 25-group page.
- Error middleware test confirms synthetic search request targets and quoted identifiers are not emitted in application logs. Reverse-proxy logging remains outside source verification.

No full frontend wildcard test command was used; only listed suites were selected.

## TypeScript, diff, and staging builds

- Backend: `./node_modules/.bin/tsc --noEmit -p tsconfig.json` — passed.
- Frontend: `./node_modules/.bin/tsc --noEmit -p tsconfig.json` — passed.
- `git diff --check` — passed.
- SS6 staged builds were superseded by final SS6.1 isolated builds: backend `/tmp/bookshop-ss6.1-20261203/backend-dist` (150 files, SHA-256 `59326be31d6a9806c2de555c5ea44c3874d25b9da14a0e6f66884597f09b2584`) and frontend `/tmp/bookshop-ss6.1-20261203/frontend-dist` (58 files, SHA-256 `d058cb445f56042045963c8cefe672322239478ba0149ce1851c260b1ce9b56e`). Both passed and include the SS6.1 source changes.
- Both builds used installed dependencies and `/tmp` output paths. No live `dist` artifacts were replaced. Build output presence does not establish runtime route behavior or production deployment.

## Browser and hardware verification

Isolated browser verification was unavailable: no browser binary or browser DOM test package was present in the installed environment, and starting the normal app could issue API calls. No browser screenshots were captured. Physical barcode scanner behavior was not tested; compatibility is assessed from source and mocked keyboard tests only.

## Scope limits

PostgreSQL query execution, actual collation/whitespace behavior, runtime indexes/plans, proxy logs, authenticated browser requests and deployed SS5 code remain unverified and require the separately approved runtime plan. See `32-ss6-release-readiness.md`.
