# R3 — PDF Test Results

## Commands

```text
cd backend
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsx --test tests/inventory-reporting-pdf.test.ts tests/inventory-reporting.test.ts tests/automation-auth.test.ts tests/daily-report-rules.test.ts tests/maintenance-mode.test.ts
```

The no-emit typecheck passed. After R3.1–R3.3 presentation and read-only guard changes, the focused suite completed with **69 tests passed, 0 failed**. It uses in-memory synthetic DTOs, injected PDF/reporting dependencies, and mocked auth/transaction boundaries. No Prisma database call is made by the tests. Existing maintenance tests use mocked setting/auth providers and local ephemeral loopback requests only.

Coverage includes generated PDFs for all four report DTOs, Helvetica and Helvetica Bold selection, embedded Noto Sinhala output for mixed-language fixtures, Addition History actor and Distribution unmapped/Omega column widths, empty datasets, all-item/inactive and missing values, zero/negative quantities, Sinhala and long names, additional company allocation, decimal-safe LKR formatting, cost warnings, addition date grouping/completeness/oversize rejection, multi-page output, bundle selection/snapshot IDs, response headers/safe filenames, and operational-to-valuation denial. Existing R2 calculation, token, legacy daily-rule and maintenance-mode regression tests also run.

## Preview files

Four synthetic PDFs were generated under `/tmp/bookshop-management-r3-preview/`; exact sizes are listed in `R3-PREVIEW-GUIDE.md`. They contain no production data and use text-only business branding so preview generation needs no database-backed logo lookup.

## Visual inspection limitation

No `pdfinfo`, `pdftotext`, `pdftoppm` or `mutool` executable is installed in the environment. The PDF headers, titles, page objects, generated buffers and multi-page behavior were checked with PDFKit-backed tests, but page images could not be produced or visually inspected. No tools were installed. Before production use, visually review the four previews or regenerated files in an approved PDF viewer for clipping, overlap, Sinhala glyphs, repeated headers, totals and grayscale readability.

No PDF preview tests access a database. No broad test suite, production build, service or n8n workflow was run.
