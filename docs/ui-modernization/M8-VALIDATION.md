# M8I — Validation

**Status:** Source/build validation complete. No deployment was performed.

## Automated checks

| Check | Result |
|---|---|
| Focused Other Invoices, users/permissions, settings, alerts/audit/exports, item summary, login/maintenance and M8 contracts | PASS — 9 test files, 0 failures |
| Full database-free frontend test suite | PASS — 293 tests, 0 failures (baseline 288; five M8 presentation/contract checks added) |
| TypeScript no-emit | PASS — `npx tsc --noEmit -p tsconfig.json` |
| Tailwind CSS 3 compilation | PASS — output `/tmp/bookshop-ui-m8-tailwind.css` |
| Isolated Vite build | PASS — `npx vite build --outDir /tmp/bookshop-ui-m8-build --emptyOutDir` |
| Lint | NOT AVAILABLE — `frontend/package.json` has no lint script |
| Diff whitespace validation | PASS — `git diff --check`; added M8 docs/test checked for trailing whitespace |

Validation uses the existing database-free frontend test suite and static/mocked contracts only. No user was created, no settings were saved, no invoice/export was generated using live data, and no salary/financial operation was run. No database or production API was accessed.

## Visual verification

Browser verification is **unavailable** in this environment. No Chromium, Chrome or Firefox executable was found, and the available tool inventory contains no browser-preview tool. No browser was installed and no preview server was started. Therefore the 1920×1080, 1366×768, 1024×768, 768×1024 and 390×844 rendered layouts, permission states, keyboard behavior, mixed Sinhala/English rendering, reduced motion and print presentation were not visually exercised. Source breakpoints, responsive overflow, focus rules, screen-only invoice styling and existing reduced-motion declarations were reviewed; that source review does not prove rendered behavior.

## M8 application files

- `frontend/src/pages/OtherInvoicesPages.css`
- `frontend/src/pages/UsersPage.tsx` (CSS import and scope class only)
- `frontend/src/pages/UsersPage.css` (new)
- `frontend/src/pages/PermissionsPage.css`
- `frontend/src/pages/SettingsPage.css`
- `frontend/src/pages/AlertsPage.tsx` (CSS import and scope class only)
- `frontend/src/pages/AlertsPage.css` (new)
- `frontend/src/pages/AuditPage.tsx` (CSS import and scope class only)
- `frontend/src/pages/AuditPage.css` (new)
- `frontend/src/styles/ExportsPage.css`
- `frontend/src/styles/ItemSalesSummaryPage.css`
- `frontend/src/pages/LoginPage.css`
- `frontend/tests/m8-module-presentation.test.mjs`

MaintenancePage, route configuration, authentication and authorization logic, business/API code, dependencies and production artifacts were not modified. M0–M7 and unrelated worktree files remain present.
