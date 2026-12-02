# M9H — Validation

**Status:** Automated source/build checks passed; browser acceptance pending.

## Automated checks

| Check | Result |
|---|---|
| Focused M9 refinement and Other Invoice regression files | Passed |
| Full database-free frontend suite | **299 passed, 0 failed** (baseline 293; six M9 tests added) |
| TypeScript no-emit | Passed: `npx tsc --noEmit -p tsconfig.json` |
| Tailwind CSS 3 compilation | Passed; output `/tmp/bookshop-ui-m9-tailwind.css` |
| Isolated Vite build | Passed: `/tmp/bookshop-ui-m9-build`; 157 modules, no warnings |
| Equivalent baseline build | Passed: `/tmp/bookshop-ui-m9-baseline`; same Vite config/dependencies |
| Lint | Not available; frontend package has no lint script |
| `git diff --check` | Passed at final review |

Focused source coverage includes quantity focus visibility, New Sale student/barcode input contracts, route permission guards, sale void duplicate-submit protection, stock destructive confirmation, salary confirmation, removed motion contracts, reduced-motion handling and maintenance presentation/timezone preservation.

## Browser checks

Not run. No supported browser executable or browser/desktop tool is available, and no browser was installed. See `M9-BROWSER-ACCEPTANCE-CHECKLIST.md` for the exact network-safe setup, mock fixtures, route/permission matrix and pending viewports/keyboard/reduced-motion/print checks. Browser acceptance remains pending for M10.

No database, API, backend, service, production artifact, or real business data was accessed. All tests are database-free and use source contracts or mocked fixtures.
