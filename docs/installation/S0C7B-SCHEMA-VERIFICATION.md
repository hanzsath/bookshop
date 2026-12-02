# S0C.7B schema and attestation verification blockers

## Available source evidence

The S0C.3 manifest pins PostgreSQL 16, the prerequisite file checksum, 13 historical Prisma migration checksums, three forward migration checksums and a list of expected final table names. The Prisma schema describes application models; migration SQL additionally defines SQL-only constraints, generated expressions, partial indexes and migration-owned system records. The migration-state classifier in `backend/tests/` is explicitly a synthetic prototype and expects schema fingerprint candidates not present in the checked-in manifest.

## Missing canonical contracts

The current manifest has no canonical prerequisite, current-release or accepted legacy schema fingerprints, nor complete normalized definitions for every required column, constraint, index, function, trigger, extension and generated expression. A list of table names or Prisma model equivalence is insufficient to classify a target as safe. PostgreSQL catalog normalization also needs validation against real PostgreSQL 16 output before a fingerprint can be trusted.

The installation attestation stores baseline identity/checksum, origin, a schema fingerprint, verification status and timestamps. It does not store a Prisma migration checksum set or system-catalog catalog version. Those facts must be independently read and compared with the artifact manifest and centralized catalog. A marker by itself cannot establish a valid installation.

The parameterized marker SQL template is now digest-pinned by the artifact verifier, but it is not included in the S0C.3 manifest. A future schema-release contract should decide how all executable inputs are represented and versioned together without changing existing historical migrations or silently replacing expected checksums.

## Required S0D work

1. In a disposable PostgreSQL 16 instance, apply the prerequisite and marker in the proposed transaction and capture the normalized catalog.
2. Replay all 13 preserved historical migrations and three forward reconciliation migrations using the supported Prisma version; capture catalog and ledger states.
3. Derive and review exact prerequisite, final-fresh and accepted-legacy fingerprints, including SQL-only objects and required system records.
4. Verify canonical normalization for types, defaults, generated expressions, check/foreign-key definitions, index predicates, extensions, functions and triggers.
5. Test missing, extra, changed, partial and legacy objects and prove each is refused or classified as designed.
6. Only after evidence review, update the versioned schema contract through a separately approved source change.

No PostgreSQL query, migration, SQL execution, schema fingerprint generation or database creation occurred during S0C.7B. Until the canonical contract exists and is verified, state discovery, final schema verification and attestation verification must fail closed; fresh installation remains unsupported.
