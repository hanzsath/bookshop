# M7C — Companies modernization

**Status:** Presentation changes complete; regression validation follows in M7H.

## Changes

- Company summary cards use consistent compact spacing.
- Company table headings/rows have stronger hierarchy and numeric cells align consistently.
- Existing horizontal table scrolling is touch-friendly and indicates focus while its interactive actions are reached.
- Existing form controls use shared control height and corner tokens.

## Preserved contracts

Company identifiers, saved company colors, packing settings and their validation, local search and active filtering, add/edit/activate/deactivate/delete behavior, confirmation requirements, existing permissions, export request/date range and company context were not changed. No company fields or access rules were added.

## Changed files

- `frontend/src/pages/CompaniesPage.css`

See [M7 validation](M7-VALIDATION.md) for company regression results.
