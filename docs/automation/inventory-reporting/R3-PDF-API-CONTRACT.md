# R3 — PDF API Contract

All paths are mounted under `/api/automation`. The four endpoints return one PDF per request and do not share a snapshot across separate calls.

| Endpoint | Required credential | Suggested filename |
|---|---|---|
| `GET /api/automation/reports/stock/pdf` | operational or valuation | `Kumari_Stock_Report_YYYY-MM-DD.pdf` |
| `GET /api/automation/reports/stock-distribution/pdf` | operational or valuation | `Kumari_Stock_Distribution_YYYY-MM-DD.pdf` |
| `GET /api/automation/reports/stock-additions/pdf` | operational or valuation | `Kumari_Stock_Additions_YYYY-MM-DD.pdf` |
| `GET /api/automation/reports/stock-valuation/pdf` | valuation only | `Kumari_Stock_Valuation_YYYY-MM-DD.pdf` |

The date suffix is the report snapshot's Colombo `reportDate`; server/request values cannot alter the filename. Authorization executes before the handler requests a report snapshot or renders. An operational bearer token is not accepted by the valuation route. If financial configuration is absent, access fails closed. A recognized operational credential sent to valuation while financial authorization is configured receives 403; invalid credentials receive 401.

Success response headers:

- `Content-Type: application/pdf`
- `Content-Disposition: attachment; filename="<fixed-safe-name>"`
- `Cache-Control: private, no-store, max-age=0`
- `X-Content-Type-Options: nosniff`
- `Content-Length`

Failure responses are JSON and contain no stack, SQL, credentials or internal database details. Authentication responses follow R2 (`401`, `403`, `503`). Resource limits return `413` with a safe code such as `PDF_TOO_MANY_ROWS`, `ADDITION_HISTORY_TOO_LARGE`, `PDF_TOO_MANY_PAGES`, `PDF_TOO_LARGE` or `PDF_BUNDLE_TOO_LARGE`. Snapshot/render infrastructure failure returns a generic `503 PDF_REPORT_UNAVAILABLE`.

The existing JSON reporting endpoints and `GET /api/automation/stock/daily-report` remain unchanged. PDF endpoints are exact GET-only maintenance-mode exemptions under the existing approved read-only automation policy.

## Future bundle contract

There is no public bundle endpoint in R3. The internal `renderInventoryPdfBundle` accepts a finalized authorized R2 digest report set, an already-authenticated scope and branding. It returns an in-memory array `{report, filename, contentType, snapshotId, buffer}`. Operational scope can return only stock/distribution/additions; valuation scope can return those plus valuation. All included documents must share one snapshot ID. No ZIP, persistent store, database tracking row, email or n8n call is created.

R4/R5 may attach these buffers to separate recipient-authorized messages only after owner approval. The valuation attachment must never be routed to an operational-only recipient.
