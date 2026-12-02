# M10 — Rollback and recovery

No deployment was performed during this finalization task. The owner identifies `frontend/dist.backup-sidebar-20261202-085121` as the pre-sidebar-fix frontend backup; read-only inspection confirms the directory exists and contains 58 files, but no restore or hash verification was performed. The companion `frontend/dist.previous-sidebar-20261202-085150` is retained. The isolated `/tmp/bookshop-ui-m9-*` and `/tmp/bookshop-ui-m10-build` directories are validation outputs, not deployment backups.

The owner's deployment rollback procedure and artifact location should be confirmed before a production rollback is attempted. Do not overwrite production files based on the isolated build directories.

Local M10 and BUG-UI-001 commits exist and have not been pushed. If source rollback is requested, inspect the selected commit's file list and dependencies, then revert only that scoped commit; do not use `git reset`, `git clean`, blanket checkout/restore, or revert earlier M0–M9 and unrelated work. The owner-provided backup may be used only through the separately approved deployment recovery procedure; do not overwrite production files from this local review.

Publication remains pending; no remote recovery action is required. Preserve the existing worktree and private evidence while the owner resolves publication scope.
