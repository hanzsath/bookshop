# INCIDENT-001 — Recurring low-stock alert transaction failures

## Summary

The Bookshop API returned HTTP 500 during sale creation. Prisma reported
`P2002` for `stock_alerts.item_id` while the sale transaction was committing.
The client could not
complete affected sales while the incident was active.

## Root cause

The prior schema enforced
`uq_unresolved_alert_per_item` as an unconditional
`UNIQUE (item_id) DEFERRABLE INITIALLY DEFERRED` constraint. This allowed only
one alert row per item for all time, including resolved alert history.
`syncStockAlert()` correctly looked for an unresolved alert before creating
one, but a resolved historical row still conflicted with the unconditional
constraint. Because enforcement was deferred, the sale transaction could fail
at commit.

## Correction

The migration `20261127181500_stock_alert_partial_unique` replaces the
unconditional constraint with an immediate partial unique index:

```sql
CREATE UNIQUE INDEX uq_unresolved_alert_per_item
ON public.stock_alerts (item_id)
WHERE resolved_at IS NULL;
```

The migration validates the expected old constraint and backing index, rejects
duplicate unresolved alerts, takes a table lock with bounded lock and statement
timeouts, and performs transactional DDL. It preserves all stock-alert rows.
The bootstrap definition in `database/schema.sql` now creates the same
unresolved-only invariant.

The backend helper `backend/src/modules/stock/sync-stock-alert.ts` now uses
Prisma's parameterized `$executeRaw` tagged-template interface with
`INSERT ... ON CONFLICT (item_id) WHERE resolved_at IS NULL DO NOTHING`.
Existing unresolved alerts keep their original snapshot, read state and
creation time. Above-threshold inventory still resolves the unresolved alert;
equal, below-threshold and negative quantities still create an alert when one
is absent. Unexpected database errors continue to propagate to the caller.

## Affected workflows

The helper is called within existing stock transactions for:

- Sale creation and sale void/reversal.
- Sale Edit stock reconciliation.
- Stock additions and adjustments.
- Other Invoice stock changes.

The change preserves the callers' transaction boundaries and inventory
locking. It does not change sale, stock or invoice calculations, negative-stock
policy, or API contracts.

## Historical verification

The reviewed database-free backend regression suite passed 322 tests, with no
failures or skips. Backend TypeScript validation passed. These tests use mocks
and source assertions; they are not PostgreSQL lifecycle or concurrency tests.

At the time, the report recorded a successful production migration, application
release and owner acceptance. Those are historical reports, not a claim that
the current production schema, deployment or application state has been
independently verified. Detailed production verification and record-integrity
evidence is retained privately and is not included in this public summary.

## Rollback

The verified previous backend artifact is preserved at:

If application rollback is needed, use the reviewed prior backend release
through the deployment owner's release procedure. Keep the corrected partial
unique index in place. Do not automatically restore the old unconditional
constraint or alter business records: repeated alert history may contain
multiple rows for an item, making the old uniqueness rule incompatible without
deleting or merging history. The specific rollback artifact identifier is
retained only in the private evidence copy.

## Remaining testing limitation

No real PostgreSQL lifecycle or concurrent transaction regression test was
run. The production schema and data were verified before and after migration,
and the atomic conflict behavior is covered by database-free tests. A dedicated
PostgreSQL concurrency test remains future verification work and must use a
separately authorized safe test environment; it must not create synthetic
production records.
