# M9 — Scoped rollback

M9 changes are limited to presentation CSS, a focused Calculator class string, regression assertions, and M9 documentation. Do not restore whole files: the touched stylesheets and components contain M0–M8 work and possibly unrelated worktree edits.

To roll back M9 only, reverse these exact M9 hunks:

- Remove `.sale-bill-line input:focus-visible` from `frontend/src/pages/NewSalePage.css`.
- Restore only the M9-removed route-entry, chart/data reveal and other total/row animation declarations/keyframes in `DashboardPage.css`, `ReportsPage.css`, `AttendancePage.css`, `SalariesPage.css`, `ExportsPage.css`, `OtherInvoicesPages.css`, `LoginPage.css`, and the sale card/line animation block in `styles/index.css`.
- Restore the Calculator trigger's former transition class in `frontend/src/components/Calculator.tsx`.
- Restore the pre-M9 presentation assertions in `frontend/tests/other-invoice-negative-stock.test.mjs` and remove `frontend/tests/m9-refinement.test.mjs` only if rolling back the M9 test addition.
- Remove only M9 documentation and M9 index/progress/risk/roadmap rows/links from `docs/ui-modernization/`.

Retain every M0–M8 change and unrelated file. Do not reset, clean, delete build artifacts in the repository, or alter backend/database/API/auth/financial code. The comparison builds and Tailwind output are under `/tmp`; they do not affect production artifacts.
