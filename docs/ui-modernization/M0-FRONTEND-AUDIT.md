# M0 — Frontend Audit

## Executive summary

The frontend is a React 18 + TypeScript + Vite SPA with React Router 7, route-level lazy loading, an established session/company context, and a working Tailwind CSS 3 installation. A light-only token file and reusable controls already exist. The modernization should therefore consolidate existing patterns and progressively migrate page styling; replacing the stack or introducing Tailwind 4 immediately is not justified by this audit.

The largest maintainability concern is styling spread across Tailwind utilities, shared global CSS, tokens, component CSS and page CSS. The largest page stylesheets are `frontend/src/styles/ReportsPage.css` and `SalariesPage.css`. The New Sale workflow is a large, business-critical component and should be migrated late and incrementally.

## Architecture findings

| Finding | Status | Evidence |
|---|---|---|
| React, Vite, TypeScript, Router | VERIFIED | `frontend/package.json`, `frontend/tsconfig.json`, `frontend/vite.config.ts` |
| React 18 app entry with strict mode and BrowserRouter | VERIFIED | `frontend/src/main.tsx` |
| Auth, toast, maintenance boundary, protected app shell | VERIFIED | `frontend/src/App.tsx`, `frontend/src/lib/auth.tsx`, `frontend/src/components/MaintenanceBoundary.tsx` |
| Pages use `React.lazy` for route-level loading, with login eager | VERIFIED | `frontend/src/App.tsx` |
| Company context and selected company persisted in browser local storage | VERIFIED | `frontend/src/lib/company.tsx` |
| API wrapper uses same-origin `/api`, credentials, JSON parsing and maintenance event handling | VERIFIED | `frontend/src/lib/api.ts` |
| Role, permission and Viewer route guards exist in the frontend | VERIFIED | `frontend/src/App.tsx`, `frontend/src/components/sidebar-navigation.ts`; backend authorization remains authoritative |
| Dev server proxies `/api` to localhost backend and allows configured host | VERIFIED | `frontend/vite.config.ts`; this does not establish production routing |
| SPA fallback, production headers/CSP, deployed artifact parity | UNVERIFIED | Requires deployment/proxy configuration review outside this source-only audit |

### Strengths

- Existing Tailwind and CSS tokens make incremental adoption possible.
- Route-level chunks avoid eagerly loading all pages.
- API and auth/company context are centralized.
- Existing UI primitives and purpose-built pure helpers provide a migration base.
- Frontend tests cover many contract and presentation invariants without requiring browser DOM packages.

### Weaknesses and duplication

- Styling conventions overlap: utilities, `@apply` component classes, global CSS, dedicated component stylesheets and page stylesheets.
- Page-local CSS is split between `pages/` and `styles/`.
- Some shared concepts have component abstractions and parallel global class implementations; adoption is inconsistent.
- Some pages/components are large; e.g. `frontend/src/pages/NewSalePage.tsx` contains a dense workflow and should not be mechanically restyled.
- `App.tsx` has no explicit catch-all route in the inspected route tree; verify intended not-found behavior before shell changes.

## Application structure

Primary source: `frontend/src/` with `components/`, `components/ui/`, `pages/`, `lib/`, and `styles/`. Entry files are `main.tsx` and `App.tsx`. Package scripts are `dev`, `build`, `preview`, `test`; no M0 command executed them. TypeScript uses strict checking and `noEmit` in `frontend/tsconfig.json`.

## Security and behavior preservation

Frontend guards improve navigation and user feedback but are not the authorization boundary. Any modernization must retain server-side permission checks, company scoping, session-based API behavior, maintenance handling, and Viewer restrictions. Do not persist new sensitive state in browser storage. See `frontend/src/lib/api.ts`, `auth.tsx`, `company.tsx`, and `App.tsx`.

## Verification limits

No browser session, production service, database, build, test suite, dependency advisory service, or external endpoint was accessed. Production health, source/deployed parity, actual visual behavior, font availability, and runtime accessibility remain unverified. Existing `frontend/dist` measurements are a local artifact observation only and its source revision was not established.
