# S0C — Fresh-install implementation plan

S0C is proposed work only. This plan is not authorization to access, create, initialize, migrate, seed, or write any database. Database-backed integration tests require separate explicit owner approval and must use disposable isolated infrastructure, never production.

## Objectives and compatibility

Provide a reproducible fresh install for independent users while preserving current authentication, Argon2 hashing, role and permission identifiers, company isolation, API contracts and existing upgrade behavior. Normal API startup must remain non-mutating. Existing deployments must use a distinct upgrade path; no initializer may reset or overwrite an existing database.

## Work packages and likely files

| Work package | Likely files (confirm during implementation) |
|---|---|
| Canonical schema/bootstrap | `backend/prisma/schema.prisma`; new baseline migration or a reviewed `backend/prisma/bootstrap/` SQL sequence; `backend/prisma/migrations/` ledger; `backend/package.json` scripts; `backend/Containerfile`; `deployment/compose.yaml` only for an explicit one-shot operator invocation. |
| System records | New versioned initializer/system-data module under `backend/prisma/` or `backend/src/cli/`; permission definitions/default source aligned with `backend/src/middleware/authorize.ts`, `backend/src/lib/company-permissions.ts`, and permission migration contracts. No fixed companies, business profile or demo records. |
| First administrator | New CLI entry under `backend/src/cli/` or `backend/prisma/`; reuse `argon2`, Prisma and current user role contract. `backend/package.json` exposes explicit command, not startup behavior. |
| Environment checks | `backend/src/config/env.ts` or a separate CLI-only schema so runtime compatibility is not changed unintentionally; `.env.example` files only after the actual supported contract is decided. |
| Tests | New database-free CLI/input/guard tests under `backend/tests/`; isolated DB integration suite under a clearly gated test path, with explicit target allowlist/confirmation and no production credentials. |
| Documentation | `docs/getting-started/INSTALLATION.md`, `CONFIGURATION.md`, `FIRST-RUN.md`, `TROUBLESHOOTING.md`; `docs/administration/UPGRADING.md`, `SECURITY.md`, and `docs/development/DATABASE.md`, `TESTING.md`; Compose/manual instructions. |

Exact scope depends on the owner decisions in the bootstrap design. Do not modify financial, inventory, permission or authentication semantics to make initialization easier.

## Required implementation sequence

1. Inventory schema differences among Prisma models, `database/schema.sql`, standalone SQL and every existing migration. Produce a reviewed table/field/index/constraint map and preserve existing migration checksums/history.
2. Agree on and implement one canonical empty baseline. Ensure required extensions, constraints, indexes, generated columns and partial indexes are represented. Remove ambiguity about standalone SQL application and migration ordering.
3. Establish versioned, repeat-safe required system records: roles, permission definitions/defaults needed by the supported authorization configuration, and only owner-approved universal settings. Do not make fixed companies or business profile values mandatory.
4. Correct/remove the broken seed script. If demo data is retained, isolate it behind an explicit demo-only command and synthetic fixture set; never call it from normal install or startup.
5. Implement explicit first-admin CLI with TTY confirmation, hidden password entry, Argon2 hashing, empty-target and existing-user refusal, schema/version checks, transaction, concurrent-initialization protection, and clear exit/error behavior. Do not use CLI password arguments, logging, default credentials, or public setup endpoints.
6. Define DB privilege separation and credential handling. If migration requires DDL, make that a separately supplied operator credential or documented phase; runtime user must not silently receive superuser rights.
7. Add a one-shot, explicit initialization path for Compose and equivalent manual commands. Keep API startup read/serve-only with useful compatibility failures.
8. Update fresh-install, upgrade, failure recovery, admin recovery and optional-demo documentation separately. Do not present an untested command as supported.

## Safeguards and acceptance criteria

- Fresh install succeeds from an empty disposable target using a documented, deterministic order.
- Full schema matches current Prisma models and application-required SQL objects; no unexplained standalone script remains a prerequisite.
- Roles/permissions match the current authorization contract and protected permission rules.
- One active superadmin can log in through the existing Turnstile and session flow using a user-selected password; no preset credentials exist.
- Initialization refuses non-empty targets, unknown schema state, existing users, or a second administrator bootstrap attempt without changing existing records.
- A simulated failure rolls back the relevant initialization transaction and leaves a documented recoverable state.
- Concurrent initializer runs cannot create multiple first admins or partially initialized records.
- Repeating the system-data step is safe and versioned; repeating account creation is refused.
- No company/student/item/employee/sale/invoice demo records are created by normal installation.
- Existing upgrade migrations remain compatible and preserve data; upgrade and fresh install use separate commands.
- Compose and manual installation use the same schema/system-data/admin contracts.
- Startup performs no schema writes or account creation.
- No production URL, credential or record appears in tests, logs or docs.

## Test strategy

### Database-free tests (can be run without database approval)

- Password prompt/input handling, no-echo and confirmation abstraction using injected TTY streams.
- URL redaction and target identity display.
- Environment validation and rejection of missing/weak configuration.
- Empty/non-empty guard decisions against a fake repository interface.
- Role/permission manifest consistency and schema version preflight logic.
- Transaction orchestration and rollback calls with a mocked data layer.
- Seed/demo command separation; normal startup does not import/run initializer.
- Documentation/script/link checks using existing tooling.

### Isolated integration tests (separate explicit owner approval required)

- Disposable PostgreSQL instance/database created specifically for tests, with network exposure disabled and synthetic credentials/records only.
- Apply canonical fresh schema and verify models, constraints, indexes, extension behavior, role/permission records and initialization marker.
- Create the first admin, authenticate through existing auth/session contract with a test Turnstile verifier boundary, then verify no password appears in output.
- Non-empty target, second initialization, concurrent initialization, injected failure and recovery cases.
- Apply upgrade migrations to a synthetic prior-version fixture and verify compatibility/data preservation.
- Docker Compose and Podman Compose smoke tests separately if both are declared supported.

Do not point these tests at production or any developer's normal database. No integration test in this S0B milestone was run.

## Risks and rollback

The largest risks are altering existing migration history, silently changing authorization defaults, initializing the wrong database, and baking owner-specific company values into an allegedly generic installer. Keep initial implementation behind explicit scripts and versioned artifacts. Preserve existing migrations and do not rewrite their checksums. Roll back initializer code/docs independently; a schema change needs its own forward-compatible rollback plan. Never roll back by dropping a database or deleting records. Existing production data must not be used as a fixture.

## Approval gates

Before implementation, owner decisions are needed on the canonical baseline, supported PostgreSQL/tooling matrix, permission evaluator mode, universal setting policy, Turnstile development path, and initializer/runtime DB roles. Before any database-backed test is executed, obtain separate explicit authorization for the isolated disposable database activity, including creation and writes. Production use is out of scope.
