# S0C.4 validation

Validation is source-level and database-free. Focused tests cover catalog shape/version/hash, runtime authorization alignment, fresh-compatible no-change classification, partial/conflicting/legacy/unknown refusal, transaction lock-and-read order, and rollback propagation through a mock adapter. The retired seed entry points contain no database client import.

No PostgreSQL connection, SQL, Prisma database command, migration, seed operation, database-backed test, container, production API, or service was used. Mock transaction behavior does not establish real PostgreSQL atomicity, isolation, advisory-lock behavior, or schema compatibility. Fresh installation remains unsupported pending the production adapter/bootstrap runner and approved disposable PostgreSQL 16 verification.

First-administrator persistence is not implemented. S0C.5 provides only an injected service/CLI source contract and must continue consuming verified initialization without changing runtime roles, permissions, sessions, authentication, company isolation, or Turnstile behavior.

## Status for subsequent work

S0C.4 is complete at source level only. S0C.5 adds an injected first-administrator source contract but no executable path. An approved adapter must prove the full S0C.3 schema and migration state; PostgreSQL 16 verification remains a separate, explicitly approved step.
