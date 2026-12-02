# M6E — Stock management

**Status:** Presentation changes complete; automated validation follows in M6G.

## Changes

- Stock table headings use semantic secondary text and numeric cells use tabular figures.
- Horizontal table/history regions retain touch scrolling and expose a visible focus treatment.
- A negative available quantity receives an additional border, danger token color and heavier weight. Existing out-of-stock status and displayed value remain present.

## Preserved contracts

No inventory request, quantity/status calculation, adjustment action, reason, permission, confirmation, audit record, history filter, movement classification or negative-stock acceptance rule changed. The negative style is applied only when the already-rendered quantity is below zero; it neither blocks nor changes an adjustment.

## Changed files

- `frontend/src/pages/StockPage.css`
- `frontend/src/pages/StockPage.tsx` (presentation class condition only)

See [M6 validation](M6-VALIDATION.md) for stock regression tests and build results.
