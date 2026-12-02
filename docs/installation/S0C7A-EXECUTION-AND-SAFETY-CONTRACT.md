# S0C.7A execution and safety contract

## Target authorization

Write adapters receive a capability issued for a requested target and one operation, not a caller-supplied `safe: true` flag. The capability binds a symbolic target reference, opaque stable target fingerprint, operation and opaque authorization reference. Target references are not connection strings. The target verifier must independently establish the actual database identity and the operator's authority; localhost, a database name, environment variable or successful connection is insufficient evidence.

The orchestrator rechecks identity before prerequisite application, migration execution and first-admin setup, and requires the same target fingerprint and authorization reference. The adapter must keep connection strings, credentials and authorization material out of result objects and logs. No production target verifier is implemented in S0C.7A.

## Artifact integrity

The injected verifier must read `database/fresh-install/manifest.json`, verify the prerequisite SHA-256, compare every original migration and forward migration checksum in exact order, and report the system catalog version/fingerprint. The orchestrator rejects missing checksums, changed values, wrong counts/order, baseline mismatch or catalog mismatch. Existing checksum tests independently pin the 13 original migrations, baseline and three forward migrations. Expected hashes must never be regenerated to make a mismatch pass.

## Write sequence and transaction boundaries

1. Apply the prerequisite baseline and its separate pending attestation marker atomically in the adapter's required schema transaction.
2. Verify the prerequisite schema and marker.
3. Run the existing Prisma migration chain normally; Prisma migration transaction boundaries are controlled by Prisma and may span multiple commits. Do not fabricate migration history or use `migrate resolve --applied`.
4. Verify migration names/checksums and actual result.
5. Verify the canonical final schema, then verify the attestation against that schema fingerprint.
6. Run S0C.4 system catalog verification.
7. Check S0C.5 first-admin eligibility, then run its separate user/audit transaction.
8. Verify the administrator before returning complete.

These are adapter contracts only. The orchestrator cannot claim a single transaction across SQL, Prisma subprocesses, verification and account creation. Any failure after writes begin is recovery-required unless an adapter proves no operation committed. No database or object is deleted on failure.

## Coordination

The full bootstrap needs a process/session-level exclusive lease across separate connections and migration subprocesses. A transaction-scoped advisory lock cannot protect the whole sequence. The existing account mutation lock `(814637, 1)` remains unchanged and is acquired by S0C.4/S0C.5 transaction adapters.

S0C.7B must define a broader shared bootstrap gate that is honored by bootstrap, migration execution and normal account-management mutations, with a documented acquisition order that avoids nested-lock deadlocks. The current user-management route lock alone does not provide whole-bootstrap coordination. The lease must be revalidated before writes, detect loss, release on process exit and fail safely after interruption. PostgreSQL semantics and contention behavior require isolated tests.

## Failure, cancellation and resume

- Before any write, cancellation returns `cancelled` and leaves no state change.
- Once prerequisite or migrations may have started, failure returns `recovery-required`; operators must re-discover schema, ledger and marker state. No automatic retry or rollback is claimed.
- Migration success followed by schema/attestation failure is still recovery-required.
- If first-admin input is cancelled after schema verification, schema and system definitions remain. The result is `administrator-pending`; a resume request must reverify target, all artifacts, schema, migration history, attestation, catalog and empty account eligibility.
- Existing users, any superadmin or ambiguous account state reject resume. Password recovery and legacy recovery are separate processes.
- S0C.5's transaction/terminal-output behavior remains authoritative; a post-commit terminal error must not be reported as a rollback.

## Integration boundary

No adapter, executable CLI, package command, startup hook, HTTP endpoint, Compose change or production configuration is added in S0C.7A. S0C.7B must review each adapter before activation. S0C.7C handles installation packaging only after 7B review. Fresh installation remains unsupported.
