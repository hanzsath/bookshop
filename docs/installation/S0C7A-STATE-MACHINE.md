# S0C.7A bootstrap state machine

`backend/src/installation/bootstrap-orchestrator.ts` defines the named stages and transition guard. Stage names and returned plans are deterministic; timestamps, connection details and secret values are excluded.

## Fresh installation path

```text
REQUEST_RECEIVED → REQUEST_VALIDATED → TARGET_VERIFIED → ARTIFACTS_VERIFIED
→ INSTALLATION_CLASSIFIED → PLAN_PREPARED → OPERATOR_CONFIRMED
→ COORDINATION_LOCKED → TARGET_REVERIFIED → INSTALLATION_RECLASSIFIED
→ PREREQUISITE_APPLIED → PREREQUISITE_VERIFIED → MIGRATIONS_COMPLETED
→ MIGRATIONS_VERIFIED → SCHEMA_VERIFIED → ATTESTATION_VERIFIED
→ SYSTEM_CATALOG_VERIFIED → ADMINISTRATOR_ELIGIBLE → ADMINISTRATOR_SETUP
→ ADMINISTRATOR_CREATED → INSTALLATION_COMPLETE
```

`plan-only` ends at `PLAN_PREPARED`. `verify-existing` ends at `EXISTING_INSTALLATION_VERIFIED` without writes. `resume-administrator` starts only from a fully verified fresh installation, re-verifies schema/attestation/catalog and skips prerequisite and migration steps.

## Terminal outcomes

| Outcome | Meaning |
|---|---|
| `plan-ready` | A write-free plan was prepared for an independently verified empty target. |
| `verified-existing` | Existing fresh/legacy state was recognized without modification. |
| `cancelled` | Operator declined before writes or an abort occurred before a write attempt. |
| `administrator-pending` | Schema, migrations, attestation and catalog were verified; first-admin setup was cancelled. A fresh verification is required to resume. |
| `failed` | A request, target, artifact, state or coordination check failed before a write attempt. |
| `recovery-required` | A write may have persisted or post-write verification failed. No cleanup or automatic retry is attempted. |
| `complete` | Schema/catalog and the created administrator were verified. |

Failures retain the last safe stage and completed stage list. Errors from adapters are mapped to a limited safe category; raw exception text is not returned. A failed stage is never described as rolled back unless its adapter proves that result.

## Safety transitions

- A write mode cannot skip request, target, artifact, classification, planning, confirmation, lease, target recheck or state recheck.
- A failed target recheck prevents the next write.
- The prerequisite must verify before migrations; migration completion must verify before final schema checks.
- Administrator eligibility is checked only after schema, attestation and system catalog verification.
- Administrator setup cancellation yields `administrator-pending`, not `complete` and not schema rollback.
- A partial schema or migration state is not resumable by the `resume-administrator` mode.
- Legacy installations can only be classified read-only; no automatic upgrade is exposed.
