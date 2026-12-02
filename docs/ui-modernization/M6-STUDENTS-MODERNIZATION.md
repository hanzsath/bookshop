# M6C — Student management

**Status:** Presentation changes complete; automated validation follows in M6G.

## Changes

- Student directory and purchase history table headings/rows have consistent hierarchy and vertical alignment.
- Student number and barcode cells use tabular numerals for easier scanning.
- Scrollable list/history regions show a local focus indicator for keyboard users.
- Registration field labels use the shared semantic secondary text token.

## Preserved contracts

No route, company filter, URL search initialization, debounce timing, pagination, student number/barcode behavior, registration field, validation, API payload, permission gate or saved purchase-history amount was changed. No student fields were added.

## Changed files

- `frontend/src/pages/StudentsPages.css`

See [M6 validation](M6-VALIDATION.md) for source tests, TypeScript, CSS compilation, build and browser-preview findings.
