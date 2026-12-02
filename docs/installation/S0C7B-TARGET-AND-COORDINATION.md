# S0C.7B target identity and coordination review

## Target identity

Candidate PostgreSQL signals include `current_database()`, the database OID from `pg_database`, `current_user`, `current_schema()`, `server_version_num`, and—where privileges permit—the cluster system identifier. They are useful consistency evidence, but none proves that an operator intended this database. Names/endpoints can be reused, clones can share copied identities, and PostgreSQL does not expose a reliable endpoint identity through the existing Prisma abstraction.

The application currently requires `DATABASE_URL` in its normal environment schema and exports a process-wide `PrismaClient` from `backend/src/config/database.ts`. That client is unsuitable as an installation target provider: using it would silently inherit application configuration. S0C.7B did not inspect any environment file and did not instantiate it.

The S0C.7A `OperatorAuthorization` structure contains caller-supplied identifiers, target and expiry fields but has no signature, trusted issuer or verification contract. Comparing those fields is not authorization. A future design needs an independently trusted operator-approval mechanism bound to a verified target identity and one operation. Missing or ambiguous evidence must reject.

## Coordination

The existing `(814637, 1)` advisory transaction lock serializes account-management changes and is preserved. It cannot cover a sequence that crosses SQL transactions, a Prisma migration process and interactive first-administrator input.

No direct `pg` or Prisma PostgreSQL adapter package is declared or installed. Prisma's pooled client does not guarantee that separate raw queries use the same session. Holding an interactive transaction open to pin a session across migration execution and human input is not an acceptable substitute: it couples the full workflow to a long transaction and its timeout/connection lifecycle. A dedicated, pinned PostgreSQL session provider is therefore a prerequisite for implementing the session-level bootstrap lease.

Even a session advisory lock only coordinates cooperating processes. It cannot prevent a DBA, unrelated client or migration tool from changing the target. The runner must recheck identity and installation state, fail on lease loss, and report uncertain outcomes without cleanup. Lock compatibility, ordering with `(814637, 1)`, loss detection and subprocess behavior require disposable PostgreSQL 16 tests.

## Decisions needed before implementation

- Approve a supported pinned PostgreSQL session driver or another reviewed equivalent; no dependency was added in S0C.7B.
- Define the trusted issuer and verification mechanism for target-bound operator authorization.
- Define operator-confirmed target evidence when cluster identity metadata is unavailable or cloned.
- Verify full-stage lock behavior and account-management coordination in isolated PostgreSQL.
