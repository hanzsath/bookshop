# M7 rollback

M7 changes are scoped to five CSS files, one new database-free presentation/contract test and M7 documentation updates. No business logic, API, permission, data or generated production artifact changed.

## Scoped rollback procedure

1. Review the current worktree and preserve M0–M6 changes and unrelated files.
2. Remove only the M7 appended presentation rules from `CompaniesPage.css`, `EmployeesPage.css`, `AttendancePage.css`, `ReportsPage.css` and `SalariesPage.css`.
3. Remove `frontend/tests/m7-module-presentation.test.mjs` if rolling back the M7 styling.
4. Remove the M7 documentation files and revert only M7-specific links/status rows/entries in the modernization README, progress, risk register and migration roadmap.
5. Run the existing frontend suite, TypeScript no-emit, Tailwind compilation, isolated build and `git diff --check` again.

Do not restore entire files from the repository baseline: `ReportsPage.css`, `AttendancePage.css` and `SalariesPage.css` already contain prior milestone foundations. Remove only M7 hunks. Do not use blanket reset/clean operations. The isolated outputs are under `/tmp`; there is no production artifact rollback required.
