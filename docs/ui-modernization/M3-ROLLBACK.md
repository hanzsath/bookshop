# M3 Rollback

M3 is not deployed. To roll back, review and restore only the M3 hunks/files:

- `frontend/src/components/ui/Button.tsx` (remove only the additive outline variant)
- `frontend/src/components/ui/Badge.tsx` (remove only the additive info tone)
- `frontend/src/components/ui/Toast.tsx` (remove only the M3 motion class)
- `frontend/src/styles/index.css` (remove M3 outline/info/toast/button style changes only)
- `frontend/tests/shared-controls.test.mjs`
- `frontend/tests/shared-data-components.test.mjs`
- Remove `frontend/tests/m3-shared-components.test.mjs`

`index.css` and existing tests also contain earlier M1 work. Do not restore whole files. Preserve M0/M1/M2 changes, unrelated work, all pre-existing untracked files and artifacts. Do not use `git reset`, `git clean`, or broad restore commands. Review and reverse only the exact M3 hunks. No production artifact rollback applies because M3 was not deployed.
