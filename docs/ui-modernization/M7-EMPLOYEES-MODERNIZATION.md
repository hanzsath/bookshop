# M7D — Employees modernization

**Status:** Presentation changes complete; regression validation follows in M7H.

## Changes

- Employee table headings and rows have consistent hierarchy and vertical alignment.
- Numeric values use tabular alignment where the existing table marks them numeric.
- Scrollable employee table shows focus while keyboard users reach row actions.
- Existing employee summary values use tabular numerals; form labels use the shared semantic secondary color.

## Preserved contracts

No employee fields/identifiers, natural number sorting, search/filter, active status, salary detail, create/edit/delete workflows, validation, permissions, API requests or payloads changed. The existing 760px narrow-screen table and horizontal scrolling remain so fields/actions are not removed.

## Changed files

- `frontend/src/pages/EmployeesPage.css`

See [M7 validation](M7-VALIDATION.md) for employee regression results.
