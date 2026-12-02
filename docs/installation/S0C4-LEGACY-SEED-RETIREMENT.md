# S0C.4 — Legacy seed retirement

The old seed implementation upserted fixed demo companies and roles before validation, then attempted to create a fixed administrator using inconsistent password/hash identifiers, and upserted application settings outside a transaction. It could leave partial writes and embedded organization assumptions.

The `db:seed` package command now invokes a database-free retirement notice and exits unsuccessfully. The old TypeScript seed path is a fail-closed shim with no Prisma or Argon2 import and no database connection. It does not redirect to another writer. No administrator is created. Existing `SATH_ADMIN_PASSWORD` references in configuration guidance are obsolete and have been removed from active setup instructions; that variable is not a supported configuration option.

No replacement execution command exists. The schema/migrations create the migration-owned role and permission catalog. S0C.4 only defines and verifies that contract. A reviewed bootstrap runner and first-administrator workflow remain future work. Do not run `db:seed`, invoke the old seed as an initialization mechanism, or infer that database initialization is currently supported.
