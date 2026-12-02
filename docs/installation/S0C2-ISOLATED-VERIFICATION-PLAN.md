# S0C.2 — Isolated PostgreSQL verification plan

This is a future test plan only. No database/container was created and no SQL was run in S0C.2. Creating a disposable database, applying migrations, or writing any records requires separate explicit owner approval. Production must never be used.

## Environment and test data

- PostgreSQL 16, matching the checked-in Compose target; record exact image/build and extension availability.
- Isolated disposable container or VM with network access limited to the test process. No production config, API URL, credentials, volume, dump or records.
- Synthetic credentials and fixtures only. No student, employee, customer, invoice or financial production data.
- Use a distinct test database role. Verify extension and DDL privileges deliberately; do not use production role credentials.
- Snapshot/restore only synthetic fixtures. Destroying a disposable test instance is allowed only after separately approved test execution; never target shared/production data.

## Verification sequence

1. **Empty-target classification:** exercise empty DB, existing public object, unexpected schema/table, stale marker, and nonempty database; only truly empty target passes fresh mode.
2. **Baseline atomicity:** apply the candidate prerequisite SQL once; verify all expected tables, columns, PK/FK/unique/check constraints, indexes, extension requirements and role prerequisites. Inject a failure before completion and confirm transaction rollback leaves no partial baseline/marker.
3. **Historical replay:** run all 13 preserved migrations from a clean baseline in order. Verify no file was modified; capture status/checksums and each resulting catalog state. Confirm migration 1’s backfill is harmless on an empty dataset and permission migration role prerequisites are present.
4. **Forward SQL reconciliation:** exercise item colour and user preferences as (a) absent, (b) exact manual SQL already applied, (c) wrong type/default/nullability/FK. Absent and exact shapes converge; incompatible shapes fail without destructive replacement.
5. **Current schema equivalence:** compare actual PG16 catalog definitions against a reviewed manifest and Prisma model expectations. Include SQL-only checks, composite tenant relationship, generated salary amount expression, stock alert partial indexes, UUID defaults/extension and all indexes/predicates.
6. **Ledger checks:** inspect Prisma `_prisma_migrations` using read-only test queries only in the approved test. Confirm baseline is represented only by its explicit version/checksum marker; all 13 historical entries were genuinely applied by Prisma; no `resolve` or fabricated row was used. Confirm fresh and legacy route final migration IDs/checksums converge.
7. **Business invariants:** synthetic financial checks for decimal precision, Other Invoice total/discount checks, salary generated amounts, invoice uniqueness/counters, negative inventory allowance, stock movement reason acceptance, sale/student/company FK isolation, duplicate barcode acceptance, SKU snapshot requiredness and alert unresolved uniqueness.
8. **Failure/retry:** fail each phase at controlled points; inspect partial status; ensure unknown/incomplete states refuse. Verify rerunning only a fully completed baseline is refused and a validated migration retry follows Prisma’s supported failure process.
9. **Upgrade compatibility:** apply the proposed forward migrations to representative synthetic prior states, including manually applied item-colour and preferences changes; verify row preservation and final catalog equivalence.
10. **Privilege and extension behavior:** test runtime role cannot perform schema DDL, initializer role has only required privileges, extension creation succeeds with documented rights, and API startup performs no DDL or data setup.

## Acceptance evidence

Require checked-in test logs without secrets/real data, baseline SHA-256, migration checksum list, normalized catalog manifest, Prisma schema comparison, explicit pass/fail for each scenario, and owner review. A successful SQL parse or static check alone is not sufficient. Do not claim a supported fresh install before all required scenarios pass.

## S0C.2 limitation

The baseline and proposed forward migrations do not exist yet; this plan cannot establish PostgreSQL execution correctness. S0D (or an owner-approved isolated verification milestone) must execute the above only after baseline authoring and separate database-operation approval.
