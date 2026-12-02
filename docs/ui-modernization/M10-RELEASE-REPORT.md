# M10 — Release report

**Status:** Local frontend checks passed; M10 is not complete because remote publication is blocked by the private-content review gate.

## Modernization and acceptance

M0–M9 source work is complete. The owner reports successful production deployment and accepts the current visual appearance; see [owner acceptance](M10-OWNER-ACCEPTANCE.md). The stated deployment, PM2 and HTTPS checks were not independently repeated. No new UI or production changes were made in M10.

## Automated validation

- Frontend tests: 299 passed, 0 failed.
- TypeScript no-emit: passed with `npx tsc --noEmit -p tsconfig.json`.
- Tailwind CSS 3: compiled successfully to `/tmp/bookshop-ui-m10-tailwind.css`.
- Isolated Vite production build: passed to `/tmp/bookshop-ui-m10-build`, 157 transformed modules, 6.88 seconds reported by Vite.
- `git diff --check`: passed.
- Lint: not available in `frontend/package.json`.
- Backend/database tests, SQL scripts, PostgreSQL concurrency tests and production probes: intentionally not run.

M9 recorded an equivalent before/after build comparison (157 modules; M9 output 1,132,714 bytes raw). The M10 output directory is approximately 1.3 MiB by `du`; the build log reports the largest JS chunk at 284,890 bytes and largest CSS asset at 118,467 bytes. These measurements do not establish runtime performance. The prior M9 baseline output remains available at `/tmp/bookshop-ui-m9-baseline`; no production artifact was replaced.

## Browser and accessibility limitations

Owner visual acceptance is recorded separately from formal browser testing. M10 did not inspect all five requested viewport sizes, keyboard flows, dialogs, print output, reduced-motion behavior, Sinhala rendering or assistive technology. No full WCAG compliance claim is made.

## Repository and publication

At review start, `main` was 12 commits ahead of `origin/main`. Two scoped local commits were then created: `39244f0 docs(ui): finalize modernization and owner acceptance` and `4583b39 feat(frontend): complete light-theme UI modernization`, followed by a documentation-only status update. The 12 original commits include frontend, backend/API/business behavior, tests and inventory reporting documentation. Untracked audit and inventory evidence includes sensitive production information; repository visibility is unknown. No remote fetch or push was performed after this finding. The exact publication gate and withheld scopes are in [M10 Git publication](M10-GIT-PUBLICATION.md).

No database was accessed or changed, and no service was restarted or redeployed during M10.
