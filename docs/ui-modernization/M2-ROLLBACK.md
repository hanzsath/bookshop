# M2 Rollback

M2 has not been deployed. To roll back only M2 presentation changes, review and restore the following M2 hunks/files to their pre-M2 versions:

- `frontend/src/components/GlobalSearch.tsx`
- `frontend/src/components/Header.css`
- `frontend/src/components/Header.tsx`
- `frontend/src/components/Layout.css`
- `frontend/src/components/Sidebar.css`
- `frontend/src/components/Sidebar.tsx`
- Remove `frontend/tests/m2-application-shell.test.mjs` if reverting the M2 test addition.

These files may also contain pre-existing M1 or earlier changes. Restore only the M2 hunks; do not revert entire files blindly. Preserve M0/M1 work, unrelated changes, existing untracked files and artifacts. Do not use `git reset`, `git clean`, or broad restore commands. The `/tmp/bookshop-ui-m2-build` output is isolated and is not a production rollback artifact.
