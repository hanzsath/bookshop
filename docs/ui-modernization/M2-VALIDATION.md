# M2 Validation

## Results

| Check | Result |
|---|---|
| Focused shell, responsive, navigation, search tests | PASS: 46 tests |
| Full frontend database-free test suite | PASS: 272 passed, 0 failed |
| TypeScript no-emit | PASS: `./node_modules/.bin/tsc --noEmit -p tsconfig.json` |
| Isolated Vite build | PASS: `./node_modules/.bin/vite build --outDir /tmp/bookshop-ui-m2-build --emptyOutDir` |
| Git whitespace | PASS: `git diff --check` |
| Lint | NOT AVAILABLE: `frontend/package.json` defines no lint script |

Tests are Node-based source/pure-helper checks with mocked/local fixtures. They do not connect to production APIs, database, SMTP, n8n or Gotenberg.

## Visual verification

No local browser executable or browser test dependency was available. No desktop/mobile screenshot was captured, and the five requested viewport sizes (1920×1080, 1366×768, 1024×768, 768×1024, 390×844) were not visually rendered. Responsive behavior is supported by existing CSS and source tests but remains **UNVERIFIED visually**.

The isolated Vite output was written under `/tmp/bookshop-ui-m2-build`; `frontend/dist` was not used. No production artifact was changed.

## Preserved contracts checked

- Existing routes and route guards remain in `App.tsx` unchanged.
- Sidebar permission filtering and active matching remain intact.
- Company switcher continues to use `useCompany`, existing active state and active-company API/context behavior.
- Search still sends its existing request with company ID, uses existing shortcut, and navigates to existing invoice details.
- Alerts remain the existing `/alerts` link and count label.
- Account/logout and mobile navigation handlers remain in place.
- Maintenance banner, route loading/error boundary and one main landmark remain.

No runtime production verification was performed.
