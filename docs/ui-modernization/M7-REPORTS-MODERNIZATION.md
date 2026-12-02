# M7B — Reports modernization

**Status:** Presentation changes complete; regression validation follows in M7H.

## Changes

- Financial report table numeric cells are right-aligned, tabular and kept readable.
- Scrollable report tables receive a visible focus treatment while an existing control is focused.
- Existing unallocated-expense and calculation notes receive a clearer semantic warning treatment.
- Existing negative profit presentation receives danger-token emphasis.
- All new report rules are inside `@media screen`; printed/exported output is left unchanged.

## Preserved contracts

All report data sources, endpoints, date presets/range handling, Asia/Colombo behavior, company filters, grouping, metrics, permission boundaries, exports, print behavior and calculations remain unchanged. The existing notices remain in place: company overhead cannot be allocated where the source does not support it, and company-level operating profit is not shown when unavailable. Salary and expenses were not silently added to any profit calculation; no forecast or synthetic metric was introduced.

## Changed files

- `frontend/src/styles/ReportsPage.css`

See [M7 validation](M7-VALIDATION.md) for focused report regression results.
