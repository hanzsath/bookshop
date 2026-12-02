# M10 — Rollback and recovery

M10 did not deploy or replace a production artifact. No verified pre-deployment frontend backup was identified. `frontend/dist` is present, but its provenance does not prove that it is a rollback copy; `/tmp/bookshop-ui-m9-*` and `/tmp/bookshop-ui-m10-build` are isolated validation outputs, not production backups.

The owner's deployment rollback procedure and artifact location should be confirmed before a production rollback is attempted. Do not overwrite production files based on the isolated build directories.

Three local M10 commits exist: `39244f0` (release documentation), `4583b39` (frontend), and a final documentation-only status update. They have not been pushed. If rollback is requested, inspect each commit's file list and dependencies, then revert only the selected M10 commit; do not use `git reset`, `git clean`, blanket checkout/restore, or revert earlier M0–M9 and unrelated work. Confirm the application owner accepts the resulting source state before any later deployment.

Publication remains pending; no remote recovery action is required. Preserve the existing worktree and private evidence while the owner resolves publication scope.
