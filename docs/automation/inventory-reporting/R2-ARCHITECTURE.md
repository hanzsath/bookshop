# R2 — Shared Inventory Reporting Service

Status: source implementation completed; production verification remains pending. This document describes checked-in code, not a claim about deployed behavior.

## Components

- `backend/src/modules/inventory-reporting/types.ts`: internal row/metadata types, limits and report errors.
- `repository.ts`: all-item reads, grouped ledger/invoice aggregates, alert counts, and bounded addition event retrieval.
- `snapshot-service.ts`: one Prisma interactive transaction at `RepeatableRead`, transaction-level `READ ONLY`, local timeouts/timezone, shared snapshot ID and report metadata.
- `calculations.ts`: pure stock, distribution, addition and current-cost valuation calculations.
- `handlers.ts` and `projection.ts`: safe HTTP error responses and explicit operational digest projection.
- `auth.ts` and `backend/src/modules/automation/routes.ts`: scoped credentials and API endpoints.

The repository aggregates invoice lines separately from stock movements to avoid join fan-out. Student lines are grouped by item and company code; Other Billing lines are grouped independently. Invoice status filters include only `completed`. The movement ledger independently retains every reason and signed quantity.

The checked-in model stores `Sale.companyId` as a relation to the current `Company` row; it does not store a company-code snapshot on each sale. Stable company codes are the approved attribution key, but historical reclassification after changing a company ID/code cannot be reconstructed from this schema alone. `StockMovement.referenceId` is an optional UUID without an invoice foreign-key relation, so unmatched/ambiguous references are surfaced as quality warnings.

## Snapshot behavior

Each request runs the repository work in one interactive Prisma transaction with `isolationLevel: RepeatableRead`; the first SQL issued inside the callback is `SET TRANSACTION READ ONLY`. Local statement timeout is 30 seconds, lock timeout is 3 seconds, and local timezone is Asia/Colombo. Interactive transaction timeout is 35 seconds and acquisition wait is capped at 3 seconds. The digest invokes the service once and gets all report objects from that snapshot. It does not persist snapshots.

`snapshotAt` is PostgreSQL `transaction_timestamp()` and `generatedAt` is the application response calculation timestamp. PostgreSQL does not expose an exact wall-clock timestamp for the MVCC snapshot; this field identifies the transaction start used for the report. `reportDate` is that timestamp's Colombo calendar date. Current inventory is never represented as a reconstructed historical closing balance.

The data snapshot is read-only by transaction configuration. Prisma 6.19.3 generated transaction types were inspected; mocked tests verify the configured `RepeatableRead` option and read-only setup calls. Actual PostgreSQL transaction behavior remains a production verification gate.

## Scope and ordering

All item rows are included, active and inactive. An absent Inventory relation remains `availableStock: null` and status `MISSING_INVENTORY`; report totals identify missing rows. SKU remains a string and is sorted naturally with deterministic lexical tie-break. Report results are not filtered by company activity. Company identity uses the stable `Company.code` values approved in R1.5C.

## Resource bounds

All-time stock additions include at most 20,000 positive `opening_stock` and `purchase` events. The additions endpoint and digest count first inside the same snapshot and return HTTP 413 (`ADDITION_HISTORY_TOO_LARGE`) instead of silently truncating. Other reports use grouped movement and invoice aggregates and do not fetch event detail. The transaction has bounded waits/timeouts; real production query plans and wall time have not been measured.

## Error and reconciliation states

Reports use `reconciled`, `warning`, `unreconciled` or `incomplete`. Missing inventory or missing company mapping makes the relevant reconciliation incomplete; movement mismatches are unreconciled; additional company codes and alert/reference anomalies are warnings. Item differences are returned and never repaired. Repository/transaction failures return a generic `REPORT_UNAVAILABLE`; no database message or stack trace is returned.

## Limits and follow-up

- No snapshot history is persisted, so later requests cannot reproduce a prior inventory state.
- Current catalog cost is fetched only for valuation-authorized requests. Operational paths omit `costPrice` from their item select.
- The 20,000 event cap may require a later paging or export design if actual all-time history exceeds it; do not drop older rows.
- Production schema/index comparison, real transaction semantics/performance, movement-reference coverage and n8n workflow review remain open.
- PDF rendering, email delivery and n8n orchestration are explicitly outside R2.
