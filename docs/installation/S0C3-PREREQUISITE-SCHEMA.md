# S0C.3 — Prerequisite schema and forward reconciliation

## Status

Source artifacts have been authored for the Strategy A path. This is not an executable or supported installation procedure. No PostgreSQL server, database, migration, seed, container, Prisma database command or SQL file was run in this work. Fresh installation remains **unsupported and unverified** pending the separately approved isolated PostgreSQL verification in S0D.

## Files and intended sequence

- [`database/fresh-install/0001-prerequisite-schema.sql`](../../database/fresh-install/0001-prerequisite-schema.sql) defines the application schema state immediately before historical Prisma migration `20261108130000_company_permissions`. It is separate from Prisma's migration directory.
- [`database/fresh-install/record-prerequisite-attestation.sql`](../../database/fresh-install/record-prerequisite-attestation.sql) is a prepared-statement template. A future explicit runner binds the baseline identifier, version and SHA-256; it must apply the baseline and marker in the same transaction. The template is not a shell-ready SQL script.
- [`database/fresh-install/manifest.json`](../../database/fresh-install/manifest.json) pins the baseline identity/checksum, PostgreSQL target, required objects and checksums for all historical and forward migrations.
- The 13 existing Prisma migrations remain first and unchanged. Three append-only migrations follow: item colour, user preferences, and installation attestation.

The intended future sequence is: independently verify the target is empty; apply the prerequisite and marker atomically; verify prerequisite catalog state; run the unchanged historical migration chain through Prisma normally; apply the three forward migrations through Prisma; then independently verify the final catalog and mark the installation attestation verified. These are design steps, not instructions to execute now. No historical migration is marked applied, resolved or otherwise fabricated.

## Historical state represented

The prerequisite includes the pre-migration application tables and standalone pre-first-migration fields needed by the checked-in chain, plus only the four role rows required by the permission foundation. It intentionally excludes schema introduced later by the migration chain, including student barcode, employee NIC, garment salary inputs, Other Invoice market-price snapshot, sale-item SKU snapshot, structured bank snapshot columns, permission/membership tables and user preferences. The base Other Invoice item SKU/name snapshots remain because they predate the Prisma chain. The salary amount is the pre-garment generated expression. The stock-movement check is in the original state that subsequent migrations expand. The stock-alert unique constraint is the historical unconditional deferred constraint that migration 13 converts to the unresolved-only partial unique index.

The schema also contains an installation-only `installation_attestations` table. This metadata is outside business data and outside `_prisma_migrations`; the Prisma model maps the table while its detailed CHECK constraints remain SQL-defined. It is not created during normal API startup. The prerequisite inserts no company, user, student, product, employee, sale, invoice, or business-setting records. The four system roles are the sole data insert.

## Forward reconciliation contracts

### Item colour

The new migration adds `items.color_code VARCHAR(7)` as nullable with no default when absent. If present, it checks type, length, nullability, generated/identity state and default before accepting it. It does not update or replace item data. Any incompatible shape raises an exception.

### User preferences

The new migration creates the table only when absent. The accepted shape is exactly three columns: `user_id UUID` primary key with a cascading FK to `users(id)`, `value JSONB NOT NULL DEFAULT '{}'::jsonb`, and `updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`. It checks the existing columns, primary key, FK target/action and constraint count, and refuses an incompatible or partial table. It does not rewrite preference rows. PostgreSQL catalog normalization and lock/rollback behavior still require S0D testing.

### Installation attestation

Fresh installs receive an origin=`fresh`, pending marker containing the baseline ID/version/SHA-256 from the prepared statement. On a legacy installation without this table, the forward migration creates the expected metadata table and adds an origin=`legacy`, pending marker with baseline fields null. An already-present empty, partial or incompatible marker table is refused. The migration checks the declared column shapes and the primary-key/named validated-check inventory. Exact check-expression catalog comparison, final schema fingerprinting and transition to verified remain explicit verifier responsibilities; this milestone does not implement a runner.

## Final schema preservation targets

The source trace intends to preserve these existing contracts:

- Both `sale_edit` and `other_invoice_edit` stock movement reasons are added by their unchanged historical migrations.
- Student barcode is nullable and its temporary company-scoped unique constraint is later removed by the unchanged migration; duplicates remain permitted.
- Salary's generated amount becomes garment-inclusive only through its existing migration.
- Sale-item SKU snapshots are added/backfilled and made required only by the existing migration.
- The stock-alert constraint becomes the unresolved-only partial unique index through the existing migration.
- The composite `(sales.company_id, sales.student_id) -> students(company_id, id)` company-isolation constraint remains. A direct `sales.company_id -> companies.id` FK is a separate candidate and is not included.
- Item colour and user preferences arrive through append-only forward migrations.

Static source inspection cannot establish PostgreSQL execution correctness or final catalog equivalence. In particular, constraint/index definitions and transaction/failure behavior require isolated PG16 evidence.

## Existing-installation protection

The baseline is for an independently created, verified empty database only. It is not an upgrade or repair script. A future runner must classify all relations, schema objects, Prisma migration records, marker rows and canonical catalog fingerprints before any write. Table presence alone is insufficient. A prerequisite schema without a matching pending marker, an unknown marker, partial Prisma history, an unexpected object or any incompatible manual SQL shape must fail closed. There is no reset/drop command and no automatic schema repair at API startup.

The exact acceptance of PostgreSQL extensions in the empty-target check, catalog fingerprint canonicalization, concurrent initialization guard, transaction grouping, and recovery after a failed historical Prisma migration remain future S0D/S0C.4 work. Do not use `prisma migrate resolve --applied`.

## Organization-specific fallback policy for a later milestone

Fresh installations should begin with generic or empty business configuration and the independent owner should supply their own identity. Existing configured values and stored invoice snapshots must remain unchanged. Missing configuration must be handled explicitly. PDF and Excel output compatibility and rendering need dedicated mocked regression coverage before source fallback values are changed. This policy is recorded for later implementation; application fallback behavior was not changed here.

## Verification required before support

S0D must test the baseline and forward migrations on disposable PostgreSQL 16 only, with synthetic fixtures and no production connection. Required cases include empty and unknown targets, baseline atomic rollback, ordered replay of all 13 historical files, all absent/exact/incompatible manual SQL states, generated salary and stock-alert definitions, nullable/non-unique barcodes, snapshots, composite tenant integrity, marker and ledger state, retries, locks/timeouts, and schema fingerprint equality. Fresh installation remains unsupported until this evidence is reviewed and an explicit bootstrap runner is separately approved and implemented.

See [S0C.2 migration strategy](S0C2-MIGRATION-STRATEGY.md), [ledger contract](S0C2-MIGRATION-LEDGER-CONTRACT.md), [schema coverage register](S0C1-SCHEMA-COVERAGE.md), and [isolated verification plan](S0C2-ISOLATED-VERIFICATION-PLAN.md).

The separately assessed [direct sale-company FK candidate](S0C3-COMPANY-FOREIGN-KEY-CANDIDATE.md) is not in this migration chain.
