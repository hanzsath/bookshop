# Testing and development workflow

## Database-free tests

- Frontend: from `frontend/`, `npm test` invokes Node's built-in test runner with `--experimental-strip-types` over `tests/*.test.mjs`. The latest recorded BUG-UI-002 validation is 307 passed, 0 failed.
- Backend: from `backend/`, `npm test` uses `tsx --test tests/*.test.ts`, but the glob includes tests with varying external requirements. Inspect each test before running it. Do not assume the whole backend suite is database-free.
- Frontend type/build: `npm run build` in `frontend/` runs `tsc -b && vite build`.
- Backend compile: `npm run build` in `backend/` runs `tsc`.

The above are script descriptions, not instructions to access production. Use synthetic fixtures and mocked dependencies. Integration/concurrency suites, `.pgtest.ts`, tests explicitly named integration, SQL scripts, host probes and network probes require separate safe-environment review and are not part of ordinary database-free validation.

## Conventions

Keep business rules in existing domain helpers/routes rather than view styles. Use Zod validation at API boundaries, preserve permission/company checks, add tests for rule and payload contracts, and keep page CSS separate. Frontend tests are commonly source-contract/pure-helper tests; do not represent them as rendered browser tests. Retain accessible labels and reduced-motion behavior.

## Dependency and schema safety

Use committed package lockfiles and `npm ci` only in an authorized development setup. Do not commit environment secrets, real records, generated production reports, build artifacts or database dumps. Schema and migration changes need an approved isolated PostgreSQL test strategy.
