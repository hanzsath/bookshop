# M6D — Item management

**Status:** Presentation changes complete; automated validation follows in M6G.

## Changes

- Catalogue headings and rows have consistent alignment and vertical centering.
- Numeric table cells use tabular numerals.
- Catalogue horizontal scrolling is touch-friendly and has a visible keyboard focus treatment.

## Preserved contracts

No search/filter/sort logic, SKU ordering, item color, prices or precision, availability, low-stock thresholds, forms, create/update/deactivate/reactivate/delete workflow, API payload, permission restriction or PDF export option was changed. No category or field was introduced.

## Changed files

- `frontend/src/pages/ItemsPage.css`

See [M6 validation](M6-VALIDATION.md) for source tests, TypeScript, CSS compilation, build and browser-preview findings.
