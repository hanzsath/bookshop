# M4 Rollback — Dashboard and Analytics

M4 is limited to dashboard presentation, descriptive panel copy, accessible grouping labels, focused dashboard test coverage and M4 documentation. No API, backend, database, permission, business calculation, dependency, deployment or production artifact change is part of this milestone.

To roll back M4 while preserving M0–M3 and unrelated work:

1. Review `git diff -- frontend/src/pages/DashboardPage.css frontend/src/pages/DashboardPage.tsx frontend/src/components/DashboardAnalytics.tsx frontend/tests/dashboard.test.mjs`.
2. Revert only the M4 hunks in those four files. Keep any unrelated concurrent hunks if present; do not reset or restore the whole worktree.
3. Remove only the M4 documentation additions (`M4-DASHBOARD-ANALYTICS.md`, `M4-DASHBOARD-INVENTORY.md`, `M4-VALIDATION.md`, this file) and the M4 lines added to `README.md`, `PROGRESS.md`, `RISK-REGISTER.md` and `MIGRATION-ROADMAP.md`.
4. Re-run the focused dashboard test and `git diff --check`.

Rollback does not require a database migration, service action or deployment change.
