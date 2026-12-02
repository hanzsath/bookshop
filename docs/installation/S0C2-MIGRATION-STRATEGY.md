# S0C.2 — Migration strategy decision

## Decision

**Preferred: Strategy A, a prerequisite schema baseline followed by the unchanged historical Prisma chain.** The baseline is planned as a separate, versioned fresh-install artifact under `database/fresh-install/`; it represents the schema and required role prerequisites immediately before `20261108130000_company_permissions`. A future explicit bootstrap tool would apply it once to a verified empty database, record its own source ID and SHA-256 in a small installation-state marker, and then invoke the existing Prisma migration chain normally.

This design does not add a row to `_prisma_migrations` for the prerequisite artifact and does not resolve or mark any of the 13 historical migrations applied. The 13 files remain unchanged and execute normally on a fresh install. Future supported changes—including reconciliation of the two manually maintained SQL features—are appended as ordinary forward Prisma migrations so fresh and existing installations converge on the same schema and migration ledger.

This is an architecture decision, not an executable schema or approval to run it. The exact prerequisite SQL, marker format, catalog verifier, and final schema must still be authored and checked in S0C.3, then verified with disposable PostgreSQL 16 under separate approval in S0D.

Repository evidence: `backend/package.json` pins the Prisma CLI dependency range at `^6.1.0`; there is no separate `prisma.config.*` file, and the schema and migration directory use Prisma's conventional `backend/prisma/schema.prisma` and `backend/prisma/migrations/` layout. This should be reconfirmed when S0C.3 edits the package or tooling.

## Historical dependency sequence

The exact checked-in migration order is:

1. `20261108130000_company_permissions`: depends on pre-existing `users` and `companies`; creates membership and membership-permission tables; backfills memberships for existing active users and companies. The backfill is a no-op on an empty install.
2. `20261110120000_permission_foundation`: creates permission catalog/default/assignment tables; requires role rows `superadmin`, `admin`, `user`, and `viewer`; inserts permission definitions and defaults.
3. `20261114120000_sales_edit_permission`: requires permission tables and role rows; inserts the sales-edit permission/default.
4. `20261114130000_allow_sale_edit_stock_movement`: requires the named stock-movement reason constraint and replaces it with a rule including sale edits.
5. `20261114160000_student_barcode`: adds nullable barcode and a company/barcode unique constraint.
6. `20261114210000_employee_nic_garment_salary`: requires employees, attendance and the attendance-rate salary shape; adds NIC/garment pay, replaces generated salary amount, and replaces attendance/day checks.
7. `20261116063500_other_invoice_edit_stock_movement`: expands the named stock-movement reason constraint again.
8. `20261116100000_other_invoice_market_price_snapshot`: adds the nullable market-price invoice item snapshot.
9. `20261117111500_other_invoice_bank_snapshots`: adds structured bank snapshot columns if absent.
10. `20261119120000_allow_duplicate_student_barcodes`: removes the earlier barcode uniqueness rule.
11. `20261120120000_items_view_permission`: inserts the items-view permission/default.
12. `20261120130000_sale_item_sku_snapshots`: adds SKU snapshot, backfills existing rows from items, then makes it required.
13. `20261127181500_stock_alert_partial_unique`: accepts a precise corrected partial unique index or replaces the expected historical unconditional deferred unique constraint.

The baseline therefore must be a **pre-migration** state, not the current final schema. It must include the prior standalone setup state needed by these migrations: base tables, company packing fields, student-billing field, Other Invoice base tables, attendance and rate-based salary tables, required role records, and exact named constraints. It must not include later columns/constraints in a way that causes these migrations to fail. The final-state `database/schema.sql` cannot be used unchanged.

## Strategy comparison

| Criterion | A. Historical prerequisite schema (preferred) | B. Final-state baseline and Prisma baselining | C. Separate fresh and legacy chains |
|---|---|---|---|
| Existing installations | Keep all existing migration rows and files. New changes append to the current chain. A new compatibility/attestation migration can reconcile already-present manual SQL only after shape verification. | Existing databases already have migration rows. Moving/replacing the directory is unsafe; baselining each existing database needs schema equivalence verification and explicit, per-target approval. | Existing systems continue on legacy chain while fresh ones start elsewhere; each deployment must choose and maintain a path. |
| Fresh correctness | Baseline is designed to satisfy exact preconditions, then all 13 migrations execute. Data-transform migrations run normally (empty input on a fresh database). | Final schema must include every SQL-only object; historical migrations must be explicitly ignored/baselined or they replay conflicting changes. | A complete current baseline can work, but needs a second migration history or explicit bridge. |
| History integrity | No historical migration is marked applied without execution. Baseline identity/checksum lives in a separate install-state marker, not Prisma history. | Prisma ORM v6 documents baselining via `migrate resolve --applied`; it records the named migration as applied and skips it. For this repository, suppressing the 13 historical migrations on a final-state database would require verified equivalence plus explicit approval for each record operation. No command was run. [Prisma ORM v6 baselining](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/baselining). | Separate ledgers risk divergence; convergence requires a common forward-only release and verified schema contract. |
| Prisma compatibility | Uses the existing Prisma migration directory unchanged after the prerequisite artifact. SQL-only baseline objects remain explicit. | `prisma migrate diff` from Prisma models cannot alone prove the SQL checks, partial indexes, generated expressions, extension and composite relationship are preserved. | Depends on custom migration orchestration or duplicate Prisma configuration/history; more moving pieces. |
| SQL-only object preservation | Hand-authored prerequisite SQL plus reviewed migration SQL can preserve checks/indexes; PostgreSQL execution still required. | Requires custom SQL additions after generated baseline and exact post-build equivalence checks. | Both paths need SQL object parity checks. |
| Future upgrades | One shared Prisma history after baseline; forward migrations apply to both paths. | One history only if all baseline resolutions are consistent; strong per-install verification is required. | Highest ongoing maintenance unless both paths merge before a defined version. |
| Operational complexity | Moderate: one preflight + transactional baseline + normal Prisma deploy; a fail-closed classifier distinguishes it from legacy state. | Moderate/high: baseline build and controlled resolve operations for applicable states. | High: separate recipes, ledgers and support matrices. |
| Accidental production risk | Baseline runner refuses any non-empty/unknown target; ordinary API startup never runs it. | `resolve` changes migration state without applying SQL and is especially risky if schema equivalence is assumed. | Operators can select the wrong chain or apply a fresh schema to an existing target. |
| Failure recovery | Baseline and marker in one transaction; failed migration remains visible through Prisma history; resume only from recognized state. | Baseline resolution does not itself verify SQL-only equivalence; failed state needs explicit repair/review. | Partial state can be difficult to identify across independent ledgers. |
| Long-term cost | Lowest if the pre-first state can be verified and future changes append to one chain. | Acceptable alternative if a complete catalog fingerprint and Prisma’s baseline behavior are demonstrated in PG16. | Highest unless temporary and retired after convergence. |

### Why A is preferred, with limits

The migration files supply explicit prerequisites and transformations, including required role names, named stock constraints, barcode add/drop order, salary conversion, and SKU backfill. This supports a pre-first-migration baseline while allowing all 13 preserved migrations to remain real applied events for a new installation. A’s design also avoids synthesizing migration history for old changes.

The pre-first schema still must be reconstructed from the older standalone schema changes; source review cannot prove the DDL executes or that every precondition matches PostgreSQL 16. The exact baseline remains unverified until S0D. If the reconstruction cannot satisfy a migration’s exact precondition without guessing, pause that object and request owner review.

## Schema conflict disposition for baseline authoring

The source establishes the following final semantics; S0C.3 must preserve them and S0D must verify them:

- Stock movement reason check includes `opening_stock`, `purchase`, `return`, `sale`, `void_reversal`, `adjustment`, `sale_edit`, and `other_invoice_edit`.
- Student barcode remains nullable and has no uniqueness rule after the add-then-drop migration pair.
- Salary amount is a stored generated decimal from full-day, half-day and garment-day counts/rates plus bonus; the later garment migration's day-count and attendance-status checks supersede the earlier salary definition.
- Sale-item SKU snapshot is required in final state. The original migration's data backfill stays unchanged and executes in the historical chain.
- Stock alerts retain the unresolved-only partial unique index on item and the partial unread index. Do not substitute an unconditional item unique rule in the final schema.
- SQL-only checks in the coverage register remain required; Prisma generation alone is not authoritative for them.
- The standalone SQL expresses a composite `(company_id, student_id)` relation to the student's company/id. Prisma also expresses a direct sale-company relation. These are logically compatible: a direct `sales.company_id → companies.id` FK is redundant given `students.company_id → companies.id` plus the composite FK, but makes the Prisma relation explicit. Proposed final state is to retain the composite tenant constraint and add the direct company FK for schema/model parity. A forward constraint migration and PG16 verification are required before adoption; do not remove either constraint without review.
- Retain the `Payment` table/model, historical invoice snapshot columns (including the legacy database account-details column), counters and all application-used indexes. No PostgreSQL enum, trigger or application-owned function was found in the reviewed sources.

These are schema-preservation decisions derived from existing checks/migrations, not new business calculations or stock rules. If PostgreSQL comparison demonstrates a different deployed/current constraint contract, stop and request owner review.

## Organization-specific fallback remediation proposal

No fallback value is repeated here. A later source-only implementation proposal should:

1. Replace organization-specific source literals with neutral, non-identifying fallback text or empty optional contact fields, and remove organization-derived report filename/metadata labels where they are not owner-configured.
2. Require owners of existing installations to confirm/configure a complete `business_info` setting before a release that changes fallback behavior. If configuration is absent/incomplete, do not deploy the behavior change until the owner selects a safe compatibility path.
3. Keep existing sale/Other Invoice snapshots immutable; fallback changes affect only new rendering where snapshots/settings are absent, never stored invoice values.
4. Preserve configured settings as the primary source for invoice PDFs, report PDF/Excel branding and output metadata. Define a neutral, stable fallback filename policy and test it.
5. Keep the existing UI/settings API payload contracts unless a separate owner-approved behavior change is planned. Add mocked tests for absent, complete and partial settings across settings, invoice creation/PDF, report exports, stock reports and generated filenames.
6. For independent fresh installs, collect business identity through owner setup before invoice/export operations that require it; do not seed another company's identity or use real contact details as universal defaults.

This proposal is separate from schema setup and has not been implemented. Existing production output preservation requires owner confirmation and an approved deployment preflight; no production state was inspected.

## Manual SQL integration and convergence

Do not execute the manual item-colour or user-preferences files as parallel setup instructions. S0C.3 should translate each into a new, append-only Prisma migration after the 13 historical migrations. Each must be safe for both cases: absent object → create the exact current shape; existing object → verify type/nullability/default/key/FK semantics and no-op only if equivalent; incompatible object → fail without replacing it. The migration remains recorded in Prisma history in either valid case. Details are in [manual SQL reconciliation](S0C2-MANUAL-SQL-RECONCILIATION.md).

## Future compatibility rules

- Keep `backend/prisma/migrations/` history unchanged; never edit a migration that could have run.
- The pre-first baseline is versioned independently and carries an exact SHA-256 marker in an installation metadata table.
- New installs: verify empty target → apply baseline and marker atomically → run Prisma deploy through all 13 historical migrations and appended reconciliation migrations → verify final schema.
- Existing fully Prisma-managed installs: do not run the prerequisite baseline; preflight exact migration history and schema; deploy only new forward migrations.
- Existing manual-SQL installs: run a migration only after each manual object matches the recognized exact shape. Unknown drift stops.
- No schema changes at API startup. No reset/drop/repair command. Existing and fresh paths converge after the same appended migration set.

These are proposed contracts; no migration or schema file was executed or created in S0C.2.

## S0C.3 implementation status

S0C.3 has since authored the pre-first-migration SQL artifact, baseline manifest and parameterized marker template, plus append-only item-colour, user-preferences and installation-attestation migrations. These files remain source-only and have not been executed. Their contracts and remaining PostgreSQL verification requirements are documented in [S0C.3 prerequisite schema](S0C3-PREREQUISITE-SCHEMA.md). Fresh installation remains unsupported pending isolated PostgreSQL verification and a reviewed initializer.
