# M6 rollback

M6 is limited to five page stylesheets, one stock quantity class condition, one new presentation test and M6 documentation. It does not change data, request payloads, calculations, permissions, dependencies or generated production artifacts.

## Scoped rollback procedure

1. Review the current worktree and preserve all pre-existing M0–M5 changes and unrelated files.
2. Remove only the M6 additions from `SalesPage.css`, `SaleEditPage.css`, `StudentsPages.css`, `ItemsPage.css` and `StockPage.css`.
3. In `StockPage.tsx`, remove only the appended `qty < 0` presentation class expression; preserve the existing stock status class and quantity rendering.
4. Remove `frontend/tests/m6-module-presentation.test.mjs` if rolling back the implementation.
5. Remove the M6 documentation files and revert only M6-specific links/status rows/entries in the modernization README, progress, risk register and migration roadmap.
6. Run the existing frontend suite, TypeScript no-emit, Tailwind compilation, isolated build and `git diff --check` again.

Do not restore whole files from the repository baseline: `StudentsPages.css` and `ItemsPage.css` are also used by existing source and a whole-file restoration could discard earlier or unrelated work. Do not use blanket resets or clean operations. The isolated build and CSS compiler outputs are under `/tmp`; there is no production artifact rollback required.
