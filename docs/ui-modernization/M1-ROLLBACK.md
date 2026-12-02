# M1 Rollback

M1 has not been deployed. To roll back the implementation before a future release, revert only these M1 implementation files to the reviewed pre-M1 versions:

- `frontend/src/styles/tokens.css`
- `frontend/tailwind.config.js`
- `frontend/src/styles/index.css`
- `frontend/src/main.tsx`
- Remove `frontend/src/styles/animations.css`
- Remove `frontend/tests/m1-theme-foundation.test.mjs`

Preserve all unrelated/pre-existing untracked files and changes. Do not use `git reset`, `git clean`, or restore the entire working tree. Review each file/hunk before any rollback. The documentation under `docs/ui-modernization/` may be retained as the M1 record or revised to mark rollback; no production artifact rollback is applicable because deployment did not occur.
