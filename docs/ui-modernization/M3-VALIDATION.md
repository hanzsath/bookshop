# M3 Validation

Validation uses local Node tests and installed frontend tooling only. No database/API, external integration, email, n8n or Gotenberg is used.

| Check | Result |
|---|---|
| Focused shared control/feedback/data component tests | PASS: 16 tests |
| Full frontend test suite | PASS: 275 passed, 0 failed (`node --test tests/*.test.mjs`) |
| TypeScript no-emit | PASS: `./node_modules/.bin/tsc --noEmit -p tsconfig.json` |
| Tailwind CSS compilation | PASS: CLI output `/tmp/bookshop-ui-m3-tailwind.css` |
| Isolated Vite build | PASS: `/tmp/bookshop-ui-m3-build` |
| `git diff --check` | PASS |
| Lint | NOT AVAILABLE: no lint script in `frontend/package.json` |
| Browser/AT/print rendering | UNVERIFIED; no browser executable observed in prior M2 checks |

Focused checks cover public Button/Badge APIs, forwarded native props, disabled/error styling, semantic badge colors, explicit negative styling, Toast roles/timing/dismissal, and reduced-motion styles. Source tests do not establish browser accessibility or visual acceptance.

Tailwind printed a non-blocking notice that local Browserslist `caniuse-lite` data is outdated. Dependencies were not updated. Visual rendering, screen reader, print output, Sinhala rendering and runtime contrast remain unverified; no browser executable was available.
