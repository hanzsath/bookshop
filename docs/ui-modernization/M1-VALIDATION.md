# M1 Validation

Validation was database-free. No production service, database, API, email, or external provider was contacted.

| Check | Result | Command / evidence |
|---|---|---|
| Frontend tests | PASS: 269 passed, 0 failed | `node --test tests/*.test.mjs` from `frontend/`; tests are local Node tests and source/pure helper checks |
| TypeScript | PASS | `./node_modules/.bin/tsc --noEmit -p tsconfig.json` from `frontend/` |
| Tailwind CSS | PASS | `./node_modules/.bin/tailwindcss -i ./src/styles/index.css -o /tmp/bookshop-ui-m1-tailwind.css --minify` |
| Vite isolated build | PASS | `./node_modules/.bin/vite build --outDir /tmp/bookshop-ui-m1-build --emptyOutDir` |
| Git whitespace | PASS | `git diff --check` |
| CSS contrast token tests | PASS | Included in 269 frontend tests |

The first isolated Vite build found Tailwind 3's restriction against a standalone stylesheet using `@layer components` without Tailwind directives in that file. The motion stylesheet was changed to ordinary class selectors, and the isolated build then passed. No source was written into `frontend/dist`; build outputs are under `/tmp`.

Vite/Tailwind emitted a non-blocking Browserslist notice that local `caniuse-lite` data is outdated. Dependencies were not updated. Visual rendering, screen reader behavior, installed font availability, print output and deployed browser behavior remain unverified. The isolated build is not a production deployment/parity check.
