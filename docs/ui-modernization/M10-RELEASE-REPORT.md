# M10 — Release report

**Status:** Owner acceptance and deployment are recorded; scoped local Git cleanup commits are complete. No push is authorized in this task.

## Modernization and acceptance

M0–M9 source work and BUG-UI-001 are complete. The owner confirms production deployment and accepts the current appearance and sidebar behavior; see [owner acceptance](M10-OWNER-ACCEPTANCE.md). The owner-reported deployment build processed 157 modules in 4.95 seconds; production HTTPS returned HTTP 200 and both named PM2 services were online per the owner. Those production observations were not independently repeated here. No new UI or production changes were made in this finalization task.

BUG-UI-002 was subsequently implemented in local commit `620f1a4`; the owner reports that fix deployed and accepted. Its database-free frontend regression baseline is 307 passed, 0 failed. That result is separate from the earlier M10 302-test baseline and is not a new production build or smoke-check claim.

## Automated validation

- Frontend tests: **302 passed, 0 failed** (latest owner-provided baseline; this finalization task changes documentation and Git ignore metadata only).
- TypeScript no-emit: passed with `npx tsc --noEmit -p tsconfig.json`.
- Tailwind CSS 3: compiled successfully to `/tmp/bookshop-ui-m10-tailwind.css`.
- Isolated Vite production build from the earlier M10 review: passed to `/tmp/bookshop-ui-m10-build`, 157 transformed modules, 6.88 seconds reported by Vite. Separately, the owner reports the deployed production build processed 157 modules in 4.95 seconds. These timings are from different builds/environments and are not runtime performance measurements.
- `git diff --check`: passed.
- Lint: not available in `frontend/package.json`.
- Backend/database tests, SQL scripts, PostgreSQL concurrency tests and production probes: intentionally not run.

M9 recorded an equivalent before/after build comparison (157 modules; M9 output 1,132,714 bytes raw). The M10 output directory is approximately 1.3 MiB by `du`; the build log reports the largest JS chunk at 284,890 bytes and largest CSS asset at 118,467 bytes. These measurements do not establish runtime performance. The prior M9 baseline output remains available at `/tmp/bookshop-ui-m9-baseline`; no production artifact was replaced.

## Browser and accessibility limitations

Owner visual acceptance is recorded separately from formal browser testing. M10 did not independently inspect all five viewport sizes, keyboard flows, dialogs, print output, reduced-motion behavior, Sinhala rendering or assistive technology. No full WCAG compliance claim is made. The owner accepts sidebar motion; no independent browser performance trace or frame-time measurement was collected.

## Repository and publication

At the start of this finalization task, `main` was 16 commits ahead of the last observed `origin/main`. This task added three scoped commits before its documentation commit: `18e632b chore(git): exclude generated deployment artifacts`, `dc0e288 test(maintenance): add guarded PostgreSQL verification tooling`, and `4836625 test(inventory): add inventory reporting preview utilities`. Reviewed UI documentation is committed separately. No safe standalone inventory/audit docs were committed; local evidence remains excluded. No push is authorized or performed. Remote synchronization and repository visibility are not confirmed.

The pre-sidebar-fix backup is `frontend/dist.backup-sidebar-20261202-085121`; read-only inspection found 58 files. The companion `frontend/dist.previous-sidebar-20261202-085150` is also retained. Neither is to be deleted or committed. No database was accessed or changed, and no service was restarted or redeployed during this finalization task.
