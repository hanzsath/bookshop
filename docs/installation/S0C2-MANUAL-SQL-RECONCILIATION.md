# S0C.2 — Manual SQL reconciliation

This is a source review and proposed forward-migration design. Neither manual SQL file was executed or converted to a migration in S0C.2. Do not infer the contents of any existing database.

## Item colour

**Current source:** `backend/prisma/add-item-color.sql` adds nullable `items.color_code VARCHAR(7)` without a default or data rewrite. `Item.colorCode` in Prisma is optional and maps to `color_code`; item routes, UI and sale selection use it for presentation. No database constraint on hex syntax is present in the SQL source or model; do not invent one.

**Fresh install:** the prerequisite schema must exclude `color_code`, because the change has no historical migration and the reconciliation is to be appended after the existing 13.

**Existing installation:** a new forward Prisma migration should add the nullable field when absent. If it exists, inspect catalog metadata and accept only varchar length 7, nullable, with no unexpected default or conflicting constraint. Any other shape fails closed. No item rows need transformation.

## User preferences

**Current source:** `backend/prisma/add-user-preferences.sql` creates `user_preferences` with `user_id UUID` primary key and FK to `users(id)` with `ON DELETE CASCADE`, `value JSONB NOT NULL DEFAULT '{}'`, and `updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`. The Prisma model agrees on fields, JSON default, user relation/cascade, and one-row-per-user key. Application source reads/writes per-user settings. No backfill is needed; absence of a row is supported by the optional one-to-one relation.

**Fresh install:** exclude the table from the prerequisite baseline and deliver it through the appended reconciliation migration, same as item colour. This keeps both install routes at one forward migration point.

**Existing installation:** if table is absent, create it. If present, verify both columns’ exact types/nullability/defaults, primary key, FK target and cascade action. Existing equivalent table is a no-op; incompatible definition is a hard error. Do not overwrite preference values or drop/recreate the table.

## Shared ledger handling

Place these changes after all 13 historical migrations in a deterministic order, with stable migration names and checksums. The migrations must validate pre-existing manual SQL shapes rather than assume that source files were run. Fresh installs receive the same migrations after the historical chain. Each valid migration is then genuinely completed or recognized as a verified no-op through Prisma’s own migration execution, not through fabricated rows.

The implementation must inspect whether existing manual DDL is represented in Prisma’s migration ledger or only in the catalog. A migration with conditional DDL still needs explicit catalog assertions: `IF NOT EXISTS` alone can hide a wrong existing shape.

## Outstanding verification

S0D must test absent, exact-existing and deliberately incompatible shapes on disposable PostgreSQL 16. It must verify migration rollback behavior, migration checksum handling, Prisma schema consistency, user preference cascade semantics, and that item colour has no unexpected default/constraint. Existing production state is not known and must not be inferred.
