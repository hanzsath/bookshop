# R2 — Database-Free Test Results

## Executed checks

Executed from `backend/`:

```text
./node_modules/.bin/tsc --noEmit
```

Result: passed, exit 0. No output artifacts were emitted.

```text
./node_modules/.bin/tsx --test tests/inventory-reporting.test.ts tests/automation-auth.test.ts tests/daily-report-rules.test.ts tests/maintenance-mode.test.ts
```

Result: 55 tests passed, 0 failed. Reporting tests use pure in-memory fixtures or mocked transaction/auth/handler boundaries. Existing maintenance-mode regression tests use mocked setting/auth functions; two tests bind an ephemeral loopback HTTP server and do not connect to PostgreSQL or an external service. The daily rules test's stock-alert mutation helper receives a mock transaction object; it did not connect to a database. No broad test command was run.

## Covered behavior

- All-item/inactive inclusion, leading-zero SKU and natural deterministic sorting.
- Missing, negative, zero, low threshold equality and normal status precedence.
- Synthetic aggregate arithmetic in test-only fixtures; no production constants or production inventory values.
- Five company codes, extra/unmapped companies and separate Other Billing quantities.
- Ledger versus final invoice line calculations without double-counting edit/void movements.
- Decimal cents, missing cost nulls, Colombo midnight grouping.
- RepeatableRead options, mocked read-only transaction setup and shared snapshot metadata.
- Operational vs valuation token separation, financial config fail-closed behavior, operational digest projection and no-store header.
- Legacy automation token and daily report rule regression tests.

## Not verified by these tests

- Production PostgreSQL compatibility, transaction READ ONLY enforcement or MVCC semantics.
- Deployed schema/index/constraint parity, query plans or production response time.
- Real historical item-level results; the fixture records only supplied owner aggregates and does not fabricate per-item production rows.
- Sale/reference lifecycle coverage across all historical data.
- Original 29 November email endpoint semantics or n8n transformation.
- Live token configuration, recipient isolation or actual maintenance-mode database behavior.

TypeScript check is not a production build. No build, deployment, database call or service operation was performed.
