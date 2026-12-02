# M5E — New Sale and Billing Validation

**Status:** Complete; visual browser verification unavailable.
**Date:** 2026-12-02.

## Planned checks

- Focused New Sale/Bill tests covering student mode, company confirmation, bill-summary scrolling, integer-cent totals, catalogue, saved Bill values, PDF/print split and M5 presentation contracts.
- Full database-free frontend test suite using existing mocked/static fixtures.
- TypeScript no-emit, Tailwind CSS 3 compilation and lint if an existing lint script is available.
- Isolated Vite build to `/tmp/bookshop-ui-m5-build`.
- `git diff --check`, whitespace scan and final worktree review.
- Browser review at 1920×1080, 1366×768, 1024×768, 768×1024 and 390×844 only if a safe browser preview is available with mocked responses and production API requests blocked.

No check may access a database, production API, real credentials or live business data; install dependencies; change backend/API files; replace production artifacts; restart services; or deploy.

## Results

| Check | Result |
|---|---|
| Focused New Sale/Bill regression group | PASS — `node --experimental-strip-types --test tests/new-sale-bill-presentation.test.mjs tests/sale-student-mode.test.mjs tests/bill-summary-scroll.test.mjs tests/billing-company-confirmation.test.mjs tests/sale-money.test.mjs tests/item-catalogue.test.mjs tests/sales-bill-presentation.test.mjs` from `frontend`; 7 test files passed. |
| Full frontend suite | PASS — `npm test --prefix frontend`; 281 tests passed, 0 failed. Database-free static/mock fixtures only. |
| TypeScript no-emit | PASS — `npx tsc --noEmit -p tsconfig.json` from `frontend`; exited 0. |
| Tailwind CSS 3 compilation | PASS — `npx tailwindcss --input src/styles/index.css --output /tmp/bookshop-ui-m5-tailwind.css --config tailwind.config.js`; exited 0. |
| Isolated Vite build | PASS — `npx vite build --outDir /tmp/bookshop-ui-m5-build --emptyOutDir` from `frontend`; exited 0. NewSale CSS 10.63 kB raw / 2.32 kB gzip; BillPage CSS 2.40 kB raw / 0.72 kB gzip. |
| Lint | NOT AVAILABLE — `frontend/package.json` defines no lint script. No lint dependency was installed. |
| Whitespace / patch check | PASS — `git diff --check`; exited 0. |
| Browser viewports and interaction review | NOT RUN — no browser executable or browser-preview tool is available. The 1920×1080, 1366×768, 1024×768, 768×1024 and 390×844 viewport rendering and keyboard/reduced-motion behavior could not be visually exercised. |

No database, production API, real credentials or live business data was used. No service was started/restarted, no dependency was installed, no backend/API file was changed, and production artifacts were not written. CSS breakpoints, keyboard semantics and print-rule preservation were reviewed statically only. Browser color/overflow and print rendering remain risks in `RISK-REGISTER.md`.
