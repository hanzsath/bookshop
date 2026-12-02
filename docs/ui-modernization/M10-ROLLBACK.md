# M10 — Rollback and recovery

M10 did not deploy or replace a production artifact. No verified pre-deployment frontend backup was identified. `frontend/dist` is present, but its provenance does not prove that it is a rollback copy; `/tmp/bookshop-ui-m9-*` and `/tmp/bookshop-ui-m10-build` are isolated validation outputs, not production backups.

The owner's deployment rollback procedure and artifact location should be confirmed before a production rollback is attempted. Do not overwrite production files based on the isolated build directories.

For local M10 documentation changes, review the exact M10 file list and restore only those files if requested. Do not use `git reset`, `git clean`, blanket checkout/restore, or revert earlier M0–M9 and unrelated work. If any future local commit is created, revert only that specific M10 commit after reviewing its file list and dependencies. No commit was created or published by the review recorded here.

Publication remains pending; no remote recovery action is required. Preserve the existing worktree and private evidence while the owner resolves publication scope.
