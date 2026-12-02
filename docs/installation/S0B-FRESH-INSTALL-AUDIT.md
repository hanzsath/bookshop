# S0B — Fresh-install architecture audit

## Scope and method

This is a source-only audit of the repository at the S0B review revision. It did not connect to PostgreSQL, run a Prisma command, execute SQL, install dependencies, start containers, or contact the production API. Findings below describe checked-in source and configuration; they do not prove that an installation has been initialized successfully.

## Current installation capabilities

The repository has separate npm projects in `backend/` and `frontend/`, npm lockfiles, Node 24 container build files, a Compose example, a Prisma schema, 13 incremental Prisma migrations, one full-looking standalone SQL snapshot, and additional standalone SQL files. `deployment/compose.yaml` defines PostgreSQL 16, an API and a Caddy-hosted frontend. Compose waits for PostgreSQL readiness, but has no migration, schema initialization, or first-user step. It is a service topology, not a fresh-install workflow. The API container generates Prisma Client during image build; that step does not initialize a database.

Manual installation is described as a possible route in the getting-started guide, but a clean Linux installation is not currently supported end to end: the canonical schema/bootstrap sequence and first-administrator provisioning are unresolved. The checked-in files establish Node 24 and PostgreSQL 16 as the current container targets. Other OS/version combinations and a manual production topology are not formally verified. The backend image installs OpenSSL for Prisma.

Relevant scripts in `backend/package.json` are `build`, `test`, `start`, `db:generate`, `db:migrate`, `db:push`, and `db:seed`. Their presence is not evidence that they safely initialize an empty database. In particular, `db:migrate` applies migrations that assume a baseline schema. `db:push` is not a reviewed substitute for migrations and standalone SQL.

## Database initialization findings

### Prisma model inventory

`backend/prisma/schema.prisma` declares 27 models: `Company`, `Student`, `Item`, `Inventory`, `StockMovement`, `Role`, `PermissionDefinition`, `RolePermissionDefault`, `UserPermissionAssignment`, `User`, `UserPreference`, `Session`, `Sale`, `SaleItem`, `Payment`, `StockAlert`, `Employee`, `SalaryEntry`, `Expense`, `AppSetting`, `AuditLog`, `EmployeeAttendance`, `OtherInvoiceCounter`, `OtherInvoice`, `OtherInvoiceItem`, `UserCompany`, and `UserCompanyPermission` (the listed inventory contains 27 models).

The PostgreSQL provider and `DATABASE_URL` are explicit. `database/schema.sql` enables `pgcrypto` and uses UUID generation. The Compose service uses PostgreSQL 16; the standalone schema header states PostgreSQL 15+. No additional extension, trigger, or user-defined database function was found in the inspected schema/migration sources. There is a generated stored expression for salary amount in a migration/schema; it is not an application-startup bootstrap step.

### Baseline and ordering

There is no initial Prisma migration that creates the base application tables. The first checked-in Prisma migration, `20261108130000_company_permissions`, creates user-company access tables referencing existing `users` and `companies`. The next, `20261110120000_permission_foundation`, creates permission tables but explicitly requires the four role rows to exist. Later migrations alter existing students, employees, salary, stock movements, invoice tables, and sale items. Some migrations also insert permission definitions/defaults and therefore depend on the role and permission foundation.

`database/schema.sql` is a substantial historical schema snapshot, not a proven canonical baseline for the current Prisma schema. It does not define the newer permission foundation tables or `user_preferences`; separate SQL files add some fields, and later Prisma migrations overlap or assume related tables. Some later fields already appear in the snapshot, so applying every standalone file and migration on top can also attempt duplicate changes. There is no authoritative manifest that says which snapshot, standalone scripts and Prisma migrations to apply, in what order, or which are already incorporated.

**Conclusion:** a clean empty database cannot be initialized using only the Prisma migration history. A theoretically viable path might start from a reviewed compatible base schema and apply a selected sequence, but the repository does not establish that sequence as complete or safe. This requires an S0C canonical baseline decision and isolated integration validation. Do not initialize a database with this repository's current artifacts by guesswork.

## Seed script findings

`backend/prisma/seed.ts` currently has a compile-time, case-sensitive identifier defect:

- It reads `adminPassword`, then calls `argon2.hash(adminpassword)` using an undeclared differently-cased name.
- It stores the result in `passwordhash`, then supplies `passwordHash`, another undeclared identifier.

The configured backend TypeScript build does not include this file (`backend/tsconfig.json` includes only `src/**/*`), so the normal `build` script does not catch the undeclared identifiers. The `db:seed` script invokes `tsx`, which can transpile the file, but with `SATH_ADMIN_PASSWORD` set the first undefined identifier fails at runtime before the user upsert. If the variable is absent, company and role upserts have already happened before the explicit error. The script has no encompassing transaction. Re-running it would leave existing company and role records unchanged due to empty `update` objects, but may still partially initialize records; the user upsert also does not update an existing user. This is not a safe initializer or recovery mechanism.

Source declares `SATH_ADMIN_PASSWORD` as a seed input, but it is not part of the validated backend environment schema. The script intends to hash with Argon2 and create a `superadmin` username, and it upserts seven fixed company records, four role records and two settings. Those fixed companies are business data, not universal installation defaults. There is no reliable evidence that the seed creates sample students, items, employees or invoices; the inspected script does not do so. Do not run it.

## First-login minimum and records

The login route looks up an active user with a role, verifies the password hash through the Argon2 verifier, creates a hashed session token and audit entry in a transaction, and sets an HTTP-only cookie. Login also requires a valid Turnstile token. Thus an initial login needs a working initialized schema, an active user with a valid Argon2 password hash and a `superadmin` role row, plus valid Turnstile site/secret configuration and reachable verification service. Session and audit tables must exist. No company membership is required merely to authenticate; company operations require active company records and applicable access.

The current static authorization map gives `superadmin` the protected `users:manage` access. If the permission evaluator rollout is enabled, permission definitions and role defaults from the permission migrations also become part of the authorization contract. The first administrator should remain a superadmin, active, with a unique username and no shared default password. Existing user-management creation is authenticated and restricted to a superadmin; it cannot bootstrap the first account.

### Data classification

| Class | Source-supported contents | Installation treatment |
|---|---|---|
| Required system data | Four role names are assumed by the permission foundation; permission definitions/defaults are migration-managed; core tables and settings storage are required by the app. | Provision only from a reviewed canonical initializer. Avoid hidden assumptions about role IDs. |
| Owner-configured data | Company identity and active status; first administrator identity; business and invoice settings, bank details, logo; Turnstile keys, origin and secrets. | Collect from the installing owner. Do not copy deployment-specific values or legacy fallback identity values. |
| Optional demonstration data | Students, products, stock, employees, sales, invoices and other records. | Omit from normal initialization. If ever offered, require a distinct explicit demo option and synthetic records. |

The schema snapshot currently includes default settings and role inserts, while the seed has different fixed settings/company behavior. These are inconsistent sources, not a confirmed universal default policy. Business fallback values exist in application source; their public suitability and replacement are a separate owner decision and are not reproduced here.

## Security/reliability findings

### Confirmed source findings

- No automatic migration or seed runs in normal API startup. Startup parses required environment values and constructs Prisma Client; the exposed health route returns a static success response and does not prove database readiness.
- Compose health-checks PostgreSQL readiness but does not check API schema compatibility or initialization completion.
- API startup requires `DATABASE_URL`, `SESSION_SECRET` of at least 32 characters and `TURNSTILE_SECRET_KEY`. Login always verifies Turnstile. Compose also requires `DB_PASSWORD` and the public frontend site key. Production must supply unique secrets and its own site configuration.
- The seed compile/runtime and partial-write defects described above are confirmed by source.
- Historical `database/schema.sql`, standalone SQL and Prisma migrations do not form a documented, unambiguous chain.
- No first-admin-only safe CLI exists. No public setup endpoint was found.

### Design requirements, not implemented mechanisms

Use a least-privilege database role for the runtime API and a separate controlled initialization role if the chosen migration system requires elevated DDL. Validate all required environment values before connecting. Keep secrets out of images, command lines and logs. A future initializer should check target identity and emptiness, require an interactive explicit confirmation, refuse non-empty/already-initialized targets, perform one transaction where PostgreSQL supports it, and produce a clear recovery state on failure. Account recovery must use an authenticated administrative path or a separately protected offline procedure. Do not run setup automatically at API startup.

## Confirmed blockers and next decision

1. Establish a canonical empty-database schema baseline and exact ordered migration plan.
2. Decide whether the baseline is a new reviewed initial migration or a versioned SQL bootstrap that is explicitly reconciled with Prisma migrations.
3. Replace the broken seed workflow with separate system-data and first-admin initialization contracts; exclude fixed company/business data.
4. Decide how first-run Turnstile configuration is provided for local setup without weakening production login checks.
5. Decide the intended universal defaults for currency, packing, other-invoice counter/settings and business profile; current sources disagree and include organization-specific fallback content.
6. Assess whether initialization-time DDL requires separate database credentials from runtime access.

See [bootstrap design](S0B-BOOTSTRAP-DESIGN.md) and [S0C plan](S0C-IMPLEMENTATION-PLAN.md). Existing general guides remain explicit that installation is unverified: [Installation](../getting-started/INSTALLATION.md), [Configuration](../getting-started/CONFIGURATION.md), and [First Run](../getting-started/FIRST-RUN.md).

## Validation boundary

This audit used source/documentation inspection only. No database URL was used; no Prisma command, SQL, seed, package install, build, container, integration test, API request, or production command was run. Fresh-install and upgrade behavior remain unverified until S0C is approved and tested against disposable isolated infrastructure.
