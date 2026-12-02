# S0C.2 — Migration ledger and installation state contract

## Two distinct records

The proposed Strategy A uses two honest kinds of evidence:

1. Prisma’s existing `_prisma_migrations` table remains the authoritative record of the 13 historical Prisma migrations and all future append-only migrations. No historical row is inserted, changed, resolved, or rewritten as part of this design.
2. A small installation-state record identifies only the separately applied fresh prerequisite baseline (`baseline ID`, exact file SHA-256, route/origin, and timestamp). On a legacy installation, the baseline ID/checksum remain null and it records `legacy` origin plus the verified catalog fingerprint; it must never claim the baseline SQL ran there. The table/record is not an application business record and must not contain credentials.

The metadata table is proposed as a SQL-only object, created transactionally by the fresh baseline and later created/reconciled by a new forward migration for existing installations. Prisma schema mapping and owner approval of this metadata contract remain future implementation work. The baseline checksum is a source identity, not proof by itself that the whole schema is correct.

## State lifecycle

| State | Required evidence | Allowed plan | Failure behavior |
|---|---|---|---|
| Empty target | No application objects, no Prisma history, no baseline marker, and no unknown public-schema objects other than explicitly allowed PostgreSQL defaults/extensions. | Fresh install only: baseline, then historical migrations, then append-only reconciliation migrations. | Any object/history/marker disqualifies “empty.” |
| Uninitialized existing target | Not a supported state. An existing database lacking application schema is indistinguishable from an intentional empty database without explicit operator confirmation and target policy. | Refuse by default; operator creates/identifies a dedicated new database and restarts the preflight. | No automatic creation or reset. |
| Baseline applied, Prisma chain not started | Marker ID and checksum match the approved baseline; exact prerequisite catalog fingerprint matches; no Prisma migration rows. | Resume only by running the preserved historical chain after explicit preflight. | Marker mismatch, missing object, extra object or any migration row → refuse. |
| Partially initialized | Partial required-object set, failed/incomplete migration row, migration prefix shorter than complete, baseline marker with inconsistent fingerprint, or interrupted tail migration. | None automatic. Require inspection against the named migration and a specific recovery plan. | Keep services stopped; do not rerun baseline or reset. |
| Existing legacy Prisma installation | All 13 known migration IDs appear once, in valid applied state; schema fingerprint matches an approved final candidate; manual SQL objects are absent or individually exact; no unknown objects/drift. | Forward-only reconciliation migrations and then future upgrades. Never run prerequisite baseline. | Unknown migration, failed row, mismatch or ambiguous manual state → refuse. |
| Existing Prisma-managed installation | All historical and later known migration IDs complete; canonical catalog fingerprint matches the corresponding release. | Forward-only future upgrades. | Do not infer from table presence alone. |
| Unknown/inconsistent | Any unknown migration, duplicate/out-of-order state, failed migration, missing required object, extra unreviewed object, bad checksum, unexplained SQL object, mismatched constraint or unavailable fingerprint. | Refuse all automatic plan. | Preserve evidence and request human review; no startup repair. |
| Verified current schema | Exact release catalog fingerprint (including SQL-only checks/indexes/expressions) matches; complete expected migration list/checksums; installation marker shape and origin are valid. | Future approved migration only. | Missing evidence means unknown, not current. |

“Fingerprint” means a deterministic canonicalization of relevant PostgreSQL catalog definitions: relation/column types, nullability/defaults, constraints, indexes and predicates, generated expressions, extension state and relevant ownership-independent semantics. A list of table names is insufficient. PostgreSQL-generated constraint names should be normalized only where semantics are identical; source identity and object semantics must both be retained.

## Fresh-install flow

1. An explicit operator command receives a target connection privately; no production URL or password is logged.
2. A read-only preflight classifies the target. Only `empty` may enter fresh initialization.
3. Apply the prerequisite baseline and baseline checksum marker in one transaction. Baseline must use transaction-safe DDL and put the marker last in the transaction.
4. Verify the prerequisite fingerprint and marker.
5. Run the existing 13 Prisma migrations unmodified in normal order; append the two manual-SQL reconciliations and installation-state attestation as reviewed forward migrations.
6. Verify final catalog fingerprint and complete migration checksums. Only then classify `verified current`.

If the baseline transaction fails, it must roll back completely. If a Prisma migration fails, leave Prisma’s native failure state intact and stop; recovery is specific to that migration. Do not rerun baseline or alter `_prisma_migrations` by hand.

## Existing-upgrade flow

1. Preflight requires a complete known migration history, recognized schema fingerprint and verified manual SQL shapes.
2. Never apply the pre-first baseline to an existing installation.
3. Apply only new append-only migrations; if manual SQL is already equivalent, the migration validates and no-ops while being genuinely recorded by the migration engine.
4. Unknown existing installations require a separate owner-approved forensic/reconciliation plan, not an auto-baseline.

No `prisma migrate resolve`, direct `_prisma_migrations` insert/update/delete, historical-file modification, `db push`, or startup-time migration is part of the selected path. If later evidence necessitates a supported Prisma baseline/resolve operation for a specific installation, it requires exact schema-equivalence proof and explicit owner approval before execution.

## Database-free classifier prototype

`backend/tests/installation-migration-state.mjs` is a pure, non-connecting prototype; `backend/tests/installation-migration-state.test.mjs` supplies synthetic inventories. It refuses missing catalog evidence, unexpected objects, unknown/failed/out-of-order migrations, migration checksum mismatches, mismatched baseline checksums, and partial state. It separates fresh-install and legacy-upgrade plans. It does not introspect a database, calculate production fingerprints, run SQL, or form part of application startup. Run its focused database-free tests with `node --test backend/tests/installation-migration-state.test.mjs`. Test results are reported separately from PostgreSQL validation.
