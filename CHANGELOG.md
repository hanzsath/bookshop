# Changelog

This changelog summarizes verified changes in the current repository history. Dates/releases are omitted because no tagged release history was established in S0. It is not a promise that every change has been deployed to every instance.

## Unreleased repository changes

- Added employee-number natural sorting and preserved blank hand-over workbook cells.
- Updated Other Invoice negative-stock behavior and compact invoice entry presentation; owner review remains requested for omitted English item names, prices and stock indicators in compact product cards.
- Added New Sale company confirmation and company-scoped invoice search with Viewer access constraints.
- Added token-scoped inventory digest/PDF reporting and related synthetic tests.
- Allowed stock-in workflows to restore negative balances under existing rules.
- Changed Dashboard's default period to the last three calendar months.
- Modernized the frontend light-theme interface and responsive components (M0–M9).
- Improved sidebar collapse/expand responsiveness (BUG-UI-001) and made Edit Sale Add item create/reveal a blank selectable row (BUG-UI-002).
- Added guarded maintenance PostgreSQL test tooling and inventory report preview utility; these are not routine database-free tests.
- Added repository modernization and operations documentation.

Refer to Git history and the relevant tests/source for exact behavior. Backend/database-related changes have not all received production-like end-to-end testing as part of S0. No deployment claim is made by this changelog.
