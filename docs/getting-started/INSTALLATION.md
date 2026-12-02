# Installation

## Support status and prerequisites

The checked-in container definitions use Node.js 24 (Debian Bookworm slim), npm lockfiles and PostgreSQL 16 Alpine. They establish the container target; other operating systems are not formally verified. The API image installs OpenSSL. Prisma requires a compatible OpenSSL runtime. Docker-compatible Compose and outbound access to package/container registries are needed for the documented container route.

The repository has separate `backend/` and `frontend/` npm projects; there is no root package manifest. Install dependencies from each package directory with `npm ci` after cloning. Do not run these commands against this workspace as part of S0.

## Fresh installation: current limitation

The container example is a local topology, not a turnkey installer. `deployment/README.md` requires starting only PostgreSQL, then restoring a reviewed schema or sanitized current test dump before API/web. No sanitized dump is included. The repository has an evolving Prisma schema, incremental migrations and standalone SQL from different points in time; blindly applying all SQL to an empty database is unsupported.

S0C.1 compared the current models, standalone schema, SQL changes and Prisma migrations. S0C.2 selected an architecture: apply a versioned pre-first-migration prerequisite schema to an explicitly verified empty database, then execute the preserved Prisma history normally. S0C.3 authored a versioned prerequisite schema, checksums/attestation template and three forward reconciliation migrations without executing them. PostgreSQL verification and an explicit safe bootstrap runner do not exist; fresh installation therefore remains **unverified and unsupported**. See the [S0C.1 schema coverage register](../installation/S0C1-SCHEMA-COVERAGE.md), [S0C.2 migration strategy](../installation/S0C2-MIGRATION-STRATEGY.md), [ledger contract](../installation/S0C2-MIGRATION-LEDGER-CONTRACT.md), and [S0C.3 schema and validation record](../installation/S0C3-PREREQUISITE-SCHEMA.md). These documents are not install instructions.

The legacy seed command has been retired and fails closed without opening a database connection. S0C.4 adds a versioned source catalog and read-only initialization verifier; S0C.5 adds an injected first-administrator service and interactive input contract. Neither milestone provides a production adapter or bootstrap runner. Fresh installation and first-administrator provisioning remain unsupported and unverified. Do not treat `db:generate`, `db:migrate`, `db:push`, or the retired seed notice as a complete installation procedure.

S0C.6 defines generic business-profile resolution for missing settings and requires an owner-configured business name before new Other Invoices can be created. It does not initialize settings or change historical invoice snapshots. Existing installations must have an authorized owner review business configuration before any future deployment of these changes. The student sales invoice PDF still has an unresolved legacy fallback, so output compatibility and public-source cleanup remain open. See the [S0C.6 audit](../installation/S0C6-BUSINESS-CONFIGURATION-AUDIT.md), [profile contract](../installation/S0C6-BUSINESS-PROFILE-CONTRACT.md) and [compatibility record](../installation/S0C6-COMPATIBILITY-AND-VALIDATION.md).

S0C.7A adds a database-free bootstrap orchestrator contract with mocked execution adapters only. It does not verify a real database target, apply the schema, run migrations or create an administrator. No executable bootstrap command is registered. Fresh installation remains unsupported pending S0C.7B adapters and isolated PostgreSQL verification. See the [S0C.7A architecture](../installation/S0C7A-BOOTSTRAP-ARCHITECTURE.md), [state machine](../installation/S0C7A-STATE-MACHINE.md) and [execution safety contract](../installation/S0C7A-EXECUTION-AND-SAFETY-CONTRACT.md).

S0C.7B remains blocked: only repository artifact integrity verification has been implemented. PostgreSQL target authorization, pinned-session coordination, database discovery, schema/attestation verification and execution adapters are not available. No database or Prisma operation was run. See the [S0C.7B adapter review](../installation/S0C7B-EXECUTION-ADAPTERS.md) and [schema verification blockers](../installation/S0C7B-SCHEMA-VERIFICATION.md). Fresh installation is unsupported; do not use the source-only bootstrap contracts to initialize a database.

## Repository and dependency setup (when bootstrap is resolved)

1. Clone the repository and inspect the chosen release/tag.
2. In `backend/`, run `npm ci`; in `frontend/`, run `npm ci`.
3. Configure a new, isolated PostgreSQL 16 instance and the backend variables in [Configuration](CONFIGURATION.md). Never point a first-run command at production or an existing database.
4. Choose and verify one canonical schema initialization path with the project owner. Do not combine the SQL snapshot, historical standalone SQL and every migration without a reviewed plan.
5. Generate Prisma Client using `npm run db:generate` from `backend/` after a valid schema is available.
6. First-administrator provisioning is not yet supported; do not invent seed credentials or use the retired seed path.
7. Start the API with `npm run dev` from `backend/` and frontend with `npm run dev` from `frontend/` for development. Ensure API/CORS and frontend routing are configured for the chosen origin.
8. For a production frontend artifact, `npm run build` in `frontend/` runs TypeScript build checks and Vite. Backend `npm run build` compiles TypeScript. Production process management and HTTPS are deployment-specific; see [Deployment](../administration/DEPLOYMENT.md).

The development server, build and database commands above are derived from package scripts and source; this guide's installation path has not been run end to end.

## Optional container topology

`deployment/compose.yaml` defines `db`, `api` and `web`; the web gateway binds to `127.0.0.1:8080`, and API/PostgreSQL are Compose-network-only. It requires `DB_PASSWORD`, `DATABASE_URL`, `SESSION_SECRET`, `TURNSTILE_SECRET_KEY` and `VITE_TURNSTILE_SITE_KEY`. It does not initialize schema or create the first user. See `deployment/README.md` and the bootstrap limitation above.

## Upgrade warning

Fresh installation and upgrading an existing deployment are different procedures. Before an upgrade, identify the exact current schema and release, create and verify backups under your own operations policy, review migration notes, and test against an isolated copy. Never run `prisma db push`, migrations, seed scripts or standalone SQL against an existing production database based only on this guide. See [Upgrading](../administration/UPGRADING.md). See the [S0C.4 initialization contract](../installation/S0C4-INITIALIZATION-CONTRACT.md) for the current source-level status; it is not an executable bootstrap procedure.
