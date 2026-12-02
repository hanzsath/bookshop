# S0C.7B execution adapter review

## Status

S0C.7B is **incomplete and blocked**. This change adds a repository artifact verifier that uses Node filesystem APIs only. It opens no database, starts no subprocess and is not wired to application startup or a command. PostgreSQL discovery, target authorization, bootstrap coordination, SQL execution, Prisma migration execution, final schema verification, attestation verification and Prisma account persistence remain unimplemented.

Fresh installation remains unsupported. The S0C.6 sales invoice PDF business-name fallback remains an owner-review compatibility blocker and was not changed.

## Implemented source-only component

`backend/src/installation/bootstrap-artifact-verifier.ts` verifies the pinned S0C.3 manifest digest, prerequisite schema digest, the parameterized attestation SQL template digest, the migration lock digest, all 13 historical and three forward migration digests, expected migration directory contents/order and the current authorization catalog fingerprint. It rejects symlinked/out-of-root files and unexpected files. It is not connected to the S0C.7A adapter graph; a future integration must bind these verified bytes to the subsequent execution to close the time-of-check/time-of-use window.

The manifest and SQL artifact digests are source-pinned. A future intentional schema release needs a separately reviewed manifest/version update; the verifier must not learn new expected values from the artifacts it is checking.

## Adapter inventory

| Responsibility | S0C.7B status | Reason / next evidence |
|---|---|---|
| Filesystem artifact integrity | Implemented, database-free | Unit tests use repository files and synthetic overlays. Execution-time byte binding remains for the integrated runner. |
| Database target identity and operator authorization | Blocked | No trusted authorization issuer/verifier exists. The S0C.7A authorization value is a plain data object and is not a signature. PostgreSQL metadata alone cannot identify the operator's intended deployment. |
| Read-only PostgreSQL discovery | Blocked | The existing classifier is a test prototype; the checked-in manifest lacks the required `fingerprints` member and complete canonical catalog definitions. |
| Cross-stage PostgreSQL lease | Blocked | No direct PostgreSQL driver or dedicated pinned-session provider is installed. Prisma pool calls do not promise connection affinity across calls. |
| Prerequisite schema execution | Not implemented | Must run atomically with the parameterized marker, but transaction compatibility and rollback have not been verified on PostgreSQL 16. |
| Prisma migration subprocess | Not implemented | No explicit target-bound process environment or verified subprocess lifecycle adapter exists. A normal Prisma command can load project environment files; execution must not inherit/fall back to the application `DATABASE_URL`. |
| Final schema and attestation verification | Blocked | No reviewed canonical prerequisite/current/legacy fingerprints. The marker alone is not sufficient proof. |
| System initialization database reader | Not implemented | S0C.4 remains a read-only contract over injected evidence, not a PostgreSQL reader. |
| First-superadmin persistence | Not implemented | S0C.5 remains an injected transaction contract. No concrete adapter may run until target, schema, catalog and coordination checks are available. |

## Execution boundary

No adapter has been registered in backend startup, package scripts, Compose, PM2 or an HTTP route. The retired seed remains retired. No SQL, Prisma database command or real driver operation was run.

S0C.7C packaging must wait until the missing adapters and S0D verification are complete. Do not treat the artifact verifier by itself as installation support.
