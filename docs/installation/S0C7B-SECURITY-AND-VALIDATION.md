# S0C.7B security and validation

## Security boundary

Only the filesystem artifact verifier is implemented. No PostgreSQL driver, Prisma client, target URL, production environment, subprocess, package command, startup hook, HTTP route or database-writing adapter was used or activated. No credential or connection string is recorded by the verifier. The artifact verifier does not make an installation safe to execute: target authorization, schema evidence and coordination remain blocked as described in the [adapter review](S0C7B-EXECUTION-ADAPTERS.md).

S0C.6 remains partially complete because the student sales invoice PDF retains a legacy organization-specific business-name fallback. This behavior was not changed. The proposed direct sale-company foreign key remains deferred; the existing composite sales/student/company relationship is preserved.

## Database-free validation

From `backend/`:

- Artifact verifier, S0C.7A orchestration, system initialization, first-administrator, authentication and authorization tests: **100 passed**.
- `node --test tests/installation-migration-state.test.mjs tests/prerequisite-schema-contract.test.mjs`: **25 passed**.
- `./node_modules/.bin/tsc --noEmit --pretty false`: **passed**.

The artifact tests check the current checked-in manifest, baseline, 16 migration files, migration lock and attestation SQL template; synthetic overlays cover changed or missing source artifacts, unexpected entries and symlinks. No mocked test proves database identity, SQL behavior, Prisma migration behavior, transaction atomicity, session lock semantics, schema equivalence or account persistence in PostgreSQL.

## Not run

- Any SQL, database query, database-backed test, Prisma database command or migration.
- A Prisma subprocess or any other subprocess pointed at a database.
- PostgreSQL target, discovery, coordination, schema, attestation, system-catalog or administrator persistence adapter tests; these adapters are not implemented.
- Frontend tests/build; frontend source is unchanged.
- PostgreSQL 16 verification; it requires separately approved disposable infrastructure and is future S0D work.

## Readiness

The artifact verifier is a reviewable source utility, not an enabled installation feature. S0C.7B does not meet its acceptance criteria and must not be reported complete. S0C.7C packaging is premature. Resolve the authorization, pinned-session driver and canonical schema-contract blockers, then implement the adapters and obtain explicit approval for isolated S0D PostgreSQL execution.
