# M8B — Other Invoices

**Status:** Presentation changes complete; regression validation follows in M8I.

## Changes

- Invoice list/detail table headings and rows have clearer hierarchy and vertical alignment.
- Existing numeric values are right-aligned with tabular figures.
- Horizontally scrollable tables show focus while keyboard users reach row actions.
- Existing invoice totals receive consistent semantic numeric emphasis.

## Preserved contracts

Invoice numbering/counters, list filters, company scoping, totals/rounding, item selection, stock warnings and behavior, void confirmation/reason, permissions, API payloads, PDF/print/Excel output remain unchanged. The structured configured bank fields (`bankName`, `bankAccountHolderName`, `bankAccountNumber`, optional `bankBranch`) are retained. The deprecated free-text Account details field is absent and was not reintroduced.

## Changed files

- `frontend/src/pages/OtherInvoicesPages.css`

See [M8 validation](M8-VALIDATION.md) for invoice contract checks.
