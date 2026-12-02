# S0B — Bootstrap design proposal

This document proposes contracts only. It does not add a CLI, database migration, endpoint, or application behavior. Actual initialization and any integration test that creates or writes a database require separate explicit owner approval.

## Shared setup contract

Docker Compose and manual Linux installation should call the same versioned initialization interfaces. Container orchestration must not have a separate implicit schema path. The eventual supported sequence should be:

1. Operator creates a new, isolated database and a dedicated initialization credential. The tool displays the selected host/database identity with secrets redacted.
2. Operator explicitly confirms that the target is disposable/new. The initializer independently verifies that the target has no application schema or records that could indicate an existing installation. Ambiguous/non-empty targets fail closed.
3. Apply exactly one reviewed canonical baseline, followed by ordered versioned migrations. Record a schema release/checksum in migration metadata. Do not combine historical snapshots and every SQL file indiscriminately.
4. Insert required system role/permission definitions and universal settings in the same documented, repeat-safe mechanism, with constraints and version checks. Never insert company or demo business records implicitly.
5. In a separate explicit command, collect the first administrator's username, display name and password. Read the password from a no-echo terminal prompt or a securely supplied file descriptor; never accept it as a CLI argument or log it. Hash using the application's Argon2 configuration.
6. In one transaction, confirm the database is still in the uninitialized state, create exactly one active `superadmin`, and set a one-way initialized marker. Fail and roll back atomically if the invariant cannot be met.
7. Print only a success/failure summary and next owner-configuration steps. Do not print the password or reusable token.
8. Start the API only after schema and bootstrap checks pass. Keep normal startup free of migrations, seed activity and first-admin creation.

The schema baseline and exact system-data list remain decisions for S0C. The current schema sources are not ready to be treated as this sequence.

## First-administrator interface requirements

Preferred design: a local-only CLI subcommand distributed with the backend, invoked by an operator on the host/container network after schema initialization. It should use the existing Prisma client and Argon2 dependency, run only when explicitly requested, and require a TTY confirmation that names the selected target without displaying credentials. A non-interactive mode should require an explicit confirmation token on standard input and still must not accept passwords in arguments. Do not add a public unauthenticated setup endpoint or create an account during server boot.

The operation must refuse if any user exists, if an initialization marker is already set, if the required `superadmin` role is missing, or if schema version checks fail. It should not overwrite or reset an existing user. A partial failure must roll back both account and initialized marker. Recovery should be a separate documented operator action, with explicit target verification and audit trail; never “fix” bootstrap by rerunning broad seed data.

The runtime login contract also requires a configured Turnstile site/secret and network verification. A development installation may use the provider's own test configuration if supported and documented; production must use keys for its own domain. Do not add a bypass to the login route as an installation shortcut.

## Data policy

- **System:** roles and permission definitions/defaults required by the selected authorization mode; schema/version metadata; only settings proven universal and safe.
- **Owner configured:** company records and names, administrator identity, business profile, bank/invoice configuration, logo, currency/packing choices where owner policy requires them, external Turnstile configuration and secret values.
- **Optional demo:** separate opt-in synthetic students/items/employees/inventory/sales/invoices. Never used by normal setup; demonstration data must be clearly labeled and removable through a separate documented path.

The existing schema snapshot seeds roles and several settings; the seed script separately inserts fixed companies, roles and settings. Neither is adopted as policy without S0C review. Existing organization-specific fallback values should not be carried into an independent installation as if universal.

## Docker Compose method

Compose currently provides PostgreSQL 16, API and web services, named database/logo volumes, a private service network and a localhost-bound web port. PostgreSQL has a readiness health check. It does not run schema initialization or create an administrator; `depends_on` does not mean that initialization has completed. The API container generates Prisma Client at build time, not against the live database.

For a supported Compose install, add an explicit, one-shot initialization invocation (or documented operator run command) that uses the shared contract above and exits non-zero on any failure. It must not be attached as automatic API startup. Use separate initialization credentials from runtime if DDL privilege separation is selected; keep secrets in a local untracked environment file or secret manager. Persist only the intended database and logo volumes. Docker and Podman Compose compatibility must be tested separately; this audit did not run either.

## Manual Linux method

Use a documented supported Node runtime (container target is Node 24), npm lockfiles, compatible OpenSSL runtime, PostgreSQL version fixed by the approved baseline, and a reverse proxy/TLS topology selected by the operator. Install backend/frontend dependencies from their respective package directories, configure environment values, generate Prisma Client, initialize the schema with the same shared contract, build both applications, then start the services under a process manager. The repository does not currently establish a complete, verified manual installation or process-management recipe.

## Fresh install, upgrade and recovery boundaries

| Operation | Proposed boundary |
|---|---|
| Fresh install | Require explicit new-target confirmation and emptiness checks; initialize the approved baseline, system records and first admin. Never point at a known existing deployment. |
| Application-only upgrade | Deploy code only after compatibility review; do not imply a schema change or run initialization. |
| Database schema upgrade | Use an explicit versioned migration command after backup and isolated rehearsal. Refuse an unknown schema state; preserve the existing migration ledger. |
| Failed initialization | Transactional units roll back; report the failed step and whether schema creation is recoverable. Resume only from a validated migration state; no blanket reset/drop command. |
| Administrator recovery | Separate operator-reviewed procedure; no shared default password, direct ad hoc hash edits, or public setup route. Preserve existing records and sessions policy. |

The exact migration and recovery commands cannot be published yet because the canonical baseline and initializer do not exist.

## Security and reliability checklist for implementation

- Validate database URL, session secret, Turnstile settings and supported initialization mode before work begins.
- Verify database identity using non-secret host/database metadata; redact URL password and sensitive query parameters.
- Refuse production-like or non-empty targets by default; require an explicit safe override only if a future reviewed migration use case needs it.
- Use separate runtime and DDL roles where feasible; grant runtime only required DML/sequence/function privileges.
- Keep password entry on a TTY/no-echo channel; Argon2 hash; no logs, shell history, process list, environment dump or command arguments containing password.
- Use transaction boundaries, uniqueness constraints, explicit initialization version marker, concurrency protection and clear retry semantics.
- Ensure role and permission rows match current authorization mode and are not inferred only from role names.
- Keep company isolation and existing authorization checks unchanged.
- Do not create companies or business/demo records without owner input.
- Avoid relying on host timezone for existing Asia/Colombo application behavior. Currency and financial defaults need an owner policy; do not assume one global business setup.
- Make startup fail clearly for schema incompatibility, but keep normal startup non-mutating.

## Decisions required before implementation

1. Canonical schema source and migration ownership: new baseline migration, SQL baseline plus Prisma migration ledger, or another reviewed strategy.
2. Exact PostgreSQL support range and required extension/version behavior.
3. Which permission-management rollout mode is supported for new installs and how definitions/defaults are bootstrapped.
4. Universal system settings versus mandatory owner-entered configuration.
5. Whether Turnstile is mandatory for all supported local/dev installs or has a provider-supported test-key procedure.
6. Supported Compose providers (Docker Compose, Podman Compose) and manual Linux distribution/runtime matrix.
7. Runtime vs initializer database privileges and credential lifecycle.

No database operation or integration test is authorized by this design document.
