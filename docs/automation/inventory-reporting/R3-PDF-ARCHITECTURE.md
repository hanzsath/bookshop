# R3 — Inventory PDF Architecture

Status: R3A–R3F source and database-free validation completed. No production PDF was requested or generated.

## Rendering flow

1. Express route scope middleware authenticates the request before the handler runs.
2. The handler requests one R2 report set from the shared snapshot service. Only the additions endpoint requests all-time event detail; only the valuation endpoint requests catalog costs.
3. The handler reads the configured `business_info` branding setting and reuses `getBusinessLogoForDocument()` after authorization. Missing/unreadable branding falls back to the verified `Kumari Enterprise` text identity without inventing contact details.
4. PDF-only presentation projections sum finalized R2 row DTOs for display totals (company totals; addition/depletion/adjustment value totals). They do not query data, alter stock, recalculate status, or redefine reconciliation formulas. Valuation sums decimal strings with integer minor units.
5. PDFKit renderers draw the finalized report DTOs. They do not import Prisma or query a database.
6. The handler returns the PDF with safe attachment headers; it does not persist it.

Implementation modules are under `backend/src/modules/inventory-reporting/pdf/`: `shared.ts`, `stock-pdf.ts`, `distribution-pdf.ts`, `additions-pdf.ts`, `valuation-view.ts`, `valuation-pdf.ts`, `distribution-view.ts`, `http.ts`, `filenames.ts`, and `bundle.ts`.

## Existing components reused

- Installed `pdfkit` dependency; no dependency changes.
- Bundled `backend/assets/fonts/noto-sans-sinhala/NotoSansSinhala-Variable.ttf` for Latin and Sinhala text.
- Existing business settings (`business_info`) and safe logo loader/conversion (`getBusinessLogoForDocument`).
- Existing A4 landscape, buffered-page pagination and repeated-header patterns in Stock Addition and report PDFs.

The synthetic previews are intentionally text-branded without a logo because generating them does not read the database-backed logo metadata. Authorized API requests reuse the existing configured logo helper where available.

## Snapshot and storage

Each individual PDF endpoint requests one R2 report set and embeds the same `snapshotId`, `snapshotAt`, `generatedAt`, report date and Asia/Colombo context in its document. Four separately requested PDF endpoints are four separately requested snapshots; they must not be described as one shared run.

`renderInventoryPdfBundle(reports, scope, branding)` is an internal in-memory helper for a trusted future digest orchestrator. Operational scope selects only stock, distribution and additions. Valuation scope selects all four. It checks shared snapshot IDs, returns report-tagged PDF buffers and filenames, and does not expose a route, ZIP, permanent file, database record, email or external storage.

## Bounds

- Maximum 20,000 report rows/events; the R2 additions limit is enforced without truncation.
- Maximum 500 PDF pages.
- Maximum 12 MiB per PDF response and 24 MiB for an internal in-memory bundle.
- Exceeding a row, event, page, or size bound returns an explicit error; no partial PDF is delivered.

PDFKit buffers output in memory. These source bounds do not substitute for production load tests; verify CPU, memory and response behavior on representative data before deployment.

## Permanent database safety policy

No automated database mutations are permitted in any current or future milestone without separate explicit owner approval. This permanent policy covers inserts, updates, deletes, test records, migrations, seeds, schema/index/role/container creation, resets, restores and repairs. Original R3 implementation and tests used no database connection, SQL or database-connected tests. R3.1 was separately authorized for a single live-data preview generation using the existing `bookshop` database in a verified `REPEATABLE READ`, `READ ONLY` transaction with bounded timeouts and Asia/Colombo timezone. It created only private PDFs under `/tmp`; no report history or metadata was persisted.

## Remaining gates

R2 production verification remains pending: deployed constraint/index parity, movement-reference coverage, actual PostgreSQL transaction behavior and query performance. The 2026-11-29 historical email discrepancy remains open pending original report generation time, endpoint semantics and sanitized n8n transformation evidence. No n8n workflow was inspected or changed in R3.
