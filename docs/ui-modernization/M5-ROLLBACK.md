# M5 Rollback — New Sale and Billing Presentation

M5 modifies only New Sale/Bill screen presentation classes and scoped CSS, a visual assertion plus focused static presentation tests, and M5 documentation. No handler, amount, calculation, company/permission rule, API, backend, database, dependency, production artifact, print stylesheet or PDF content change is intended.

To roll back M5 while preserving M0–M4 and all unrelated work:

1. Review `git diff -- frontend/src/pages/NewSalePage.css frontend/src/pages/NewSalePage.tsx frontend/src/pages/BillPage.css frontend/src/pages/BillPage.tsx frontend/tests/sale-student-mode.test.mjs` and the untracked `frontend/tests/new-sale-bill-presentation.test.mjs`.
2. Revert only M5 hunks in those files. In `NewSalePage.tsx` remove only the `sale-grand-total` and `sale-grand-total-value` class additions. In `BillPage.tsx` remove only the `bill-status bill-status-void` class addition.
3. If restoring the previous product card presentation, restore only the removed animated-border, section-entry and selected-count keyframes/rules in `NewSalePage.css`; retain any unrelated edits.
4. Remove only `frontend/tests/new-sale-bill-presentation.test.mjs`, the M5 documentation files and the M5-specific README/progress/risk/roadmap entries.
5. Re-run the focused billing test group and `git diff --check`.

Do not reset, clean or restore the full worktree. No database, service or deployment rollback is required.
