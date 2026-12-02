# S0C.4 — System initialization contract

## State and verification

The pure planner accepts externally verified evidence only. Before it can recognize a fresh installation, evidence must match the S0C.3 baseline identifier, version and checksum; show a complete required-object inventory with no unexpected objects; show a verified fresh attestation whose schema fingerprint matches; and show the complete supported migration chain as verified fresh. A marker table or table-name list alone is not evidence.

The planner classifies a compatible fresh attestation with migration-owned definitions and no operational business records as `verified-fresh-installation`; a matching catalog with existing business records is `already-initialized`. Both return `no-change`, because the existing schema/migrations already created mandatory system definitions. Partial role/permission/default sets are refused as `partial-initialization`; differing definitions or unexpected records are refused as `conflicting-initialization`; a legacy origin requires separate reconciliation; and missing, pending or unknown evidence is refused. It never repairs an installation.

The current schema/migration path already creates the required system roles, permission definitions, and role defaults. There is no separate persistent catalog-version field in the attestation contract. Therefore this S0C.4 module does not claim to provision a new persistent catalog version or make system-record writes. Adding a tracking table or writing a fabricated migration record is not allowed. A future catalog-version upgrade needs its own reviewed contract and schema decision.

## Transaction boundary

`verifySystemInitialization` requires an explicitly injected adapter and runs lock acquisition plus evidence re-read inside the adapter transaction. The interface deliberately has no write methods. A future PostgreSQL adapter must acquire a transaction-scoped initialization lock, repeat schema/attestation/migration and catalog checks after the lock, and commit only successful verification. Any refusal/error must abort its transaction. Mock tests verify call ordering and propagated rollback behavior only; they do not prove PostgreSQL locking or atomicity.

There is no production adapter, database connection, command-line runner, endpoint, startup hook, or automatic execution path. Real initialization remains unavailable until those are separately reviewed and verified. Do not execute this module against any database.

## Repeat behavior and existing installations

Matching migration-owned definitions produce no change. Settings, counters, role assignments, user-specific permissions, users, company memberships and business records are never reset or changed. Missing definitions are not silently restored. A verified legacy installation is never sent through fresh initialization. Unknown or partially initialized states fail closed.

The existing application startup remains unchanged and performs no initialization. First-administrator provisioning is a separate S0C.5 contract and must require successful verification first.
