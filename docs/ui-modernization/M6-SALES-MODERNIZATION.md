# M6B — Sales management

**Status:** Presentation changes complete; automated validation follows in M6G.

## Changes

- Sales overview spacing is more compact and filters remain consistently aligned.
- Table headings and rows have stronger hierarchy, vertical centering and tabular numeric alignment for totals.
- The horizontally scrollable sales table exposes a visible keyboard focus treatment; the existing minimum readable width and all columns remain.
- Row action spacing remains compact while retaining each existing action and permission-based visibility.
- Sale amendment section headings and summary values use clearer semantic hierarchy. The sticky action bar has a divider and accounts for device safe-area inset.

## Preserved contracts

No sales filters, company scoping, pagination, summary visibility, calculations, permissions, void reason requirement, confirmation, API call, PDF action, invoice numbering, edit field access, revision guard, validation or stock movement logic was changed. Existing dashboard/financial data paths are unchanged.

## Changed files

- `frontend/src/pages/SalesPage.css`
- `frontend/src/pages/SaleEditPage.css`

See [M6 validation](M6-VALIDATION.md) for source tests, TypeScript, CSS compilation, build and browser-preview findings.
