# M8 rollback

M8 changes are limited to scoped page styles, CSS imports/scope classes for Users/Alerts/Audit, one database-free regression test and M8 documentation. No route, permission/auth behavior, settings values, financial logic, API, database or production artifact changed.

## Scoped rollback procedure

1. Review the current worktree and preserve M0–M7 changes and unrelated files.
2. Remove only M8 presentation rules from `OtherInvoicesPages.css`, `PermissionsPage.css`, `SettingsPage.css`, `ExportsPage.css`, `ItemSalesSummaryPage.css` and `LoginPage.css`.
3. Remove only the M8 additions in the new `UsersPage.css`, `AlertsPage.css` and `AuditPage.css`. Remove their CSS imports and wrapper scope classes from the three corresponding TSX files; preserve all handlers and existing markup.
4. Remove `frontend/tests/m8-module-presentation.test.mjs` if rolling back the presentation changes.
5. Remove the M8 documentation files and revert only M8-specific links/status rows/entries in the modernization README, progress, risk register and migration roadmap.
6. Run the existing frontend suite, TypeScript no-emit, Tailwind compilation, isolated build and `git diff --check` again.

Do not restore whole files from the repository baseline: `OtherInvoicesPages.css`, `SettingsPage.css`, `PermissionsPage.css`, `ExportsPage.css`, `ItemSalesSummaryPage.css` and `LoginPage.css` contain existing UI foundations that must be retained. Remove only M8 hunks. Do not use blanket reset/clean operations. Isolated build/compiler outputs are under `/tmp`; there is no production artifact rollback required.
