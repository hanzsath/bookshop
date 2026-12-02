# S0C.7A bootstrap orchestration architecture

## Status

The source-level orchestrator coordinates injected contracts and has database-free mocked tests. It does not instantiate Prisma, read environment variables, open a database connection, invoke a subprocess, register a command or run during server startup. No production execution adapter exists. Fresh installation remains unsupported and unverified.

## Components connected by the contract

- **Request validation:** accepts one of plan-only, fresh-install, verify-existing or resume-administrator and validates target-bound operator authorization for write modes.
- **Target verifier:** issues a capability bound to the requested target fingerprint and one operation. Reverification must return the same identity and authorization reference.
- **Artifact verifier:** checks the S0C.3 manifest, baseline checksum, 13 ordered historical migrations, three ordered forward migrations and system catalog fingerprint. The orchestrator also compares the verifier result to the expected manifest contract supplied by its adapter.
- **Installation discovery/classification:** returns an explicit empty, resumable, verified fresh, verified legacy, partial, conflicting or unknown state. It must use canonical schema and migration evidence, not table names alone.
- **Planner/state machine:** constructs a deterministic ordered plan and enforces allowed stage transitions.
- **Execution contracts:** injected prerequisite, Prisma migration, final schema, attestation and catalog verification operations.
- **Administrator contracts:** delegates eligibility and interactive setup to the existing S0C.5 contracts; setup is never available before schema and catalog verification.
- **Coordination lease:** spans the full multi-connection/subprocess bootstrap sequence. It is not the existing transaction-scoped account lock.

The orchestrator returns only status, stage names, sanitized failure categories and recovery flags. It does not return database identity fingerprints, authorization references, credentials or administrator details.

## Modes

| Mode | Allowed state | Effect |
|---|---|---|
| `plan-only` | Verified empty target | Returns a stable plan. No operator write authorization, confirmation, lock or write adapter is invoked. |
| `fresh-install` | Verified empty target | Requires target-bound authorization, explicit confirmation, a cross-process lease and fresh state revalidation before writes. |
| `verify-existing` | Verified fresh or verified legacy installation | Read-only classification. It does not reconcile or upgrade. |
| `resume-administrator` | Fully verified fresh schema with fresh admin eligibility | Rechecks target, artifacts, schema, attestation, catalog and account eligibility, then delegates only administrator setup. It never reruns schema migrations. |

Partial, conflicting, unknown and incompatible states fail closed. There is no reset, repair or automatic legacy reconciliation mode.

## Existing contracts

The S0C.4 system initialization service remains a read-only system catalog verifier and uses account transaction lock `(814637, 1)`. The S0C.5 eligibility classifier and account service retain their fail-closed rules and transaction contract. The S0C.5 interactive layer remains unregistered and is invoked through an injected setup callback only after verification. Legacy seed execution remains retired. S0C.6 business configuration is not initialized by bootstrap; its sales invoice PDF compatibility blocker remains open.

## Later work

S0C.7B must implement the target, artifact, discovery, cross-process coordination, SQL, Prisma, attestation, catalog and account adapters under a separately reviewed execution boundary. S0C.7C may then design Docker/manual installation integration. Neither stage may claim supported installation before isolated PostgreSQL 16 verification succeeds.
