# M1 — Light Theme Foundation

**Status:** Implemented and locally validated; not deployed.
**Scope:** Frontend tokens, Tailwind theme mapping, shared base-control styling, and opt-in motion primitives.

## Decisions

- Kept React/Vite/TypeScript/Router and Tailwind 3. No dependencies or lockfiles changed.
- Preserved light-only `color-scheme: light`; no dark theme or appearance detection was added.
- Kept legacy CSS token aliases to avoid breaking existing selectors.
- Centralized Tailwind brand colors, font stacks, shadows and radii on CSS variables in `styles/tokens.css`.
- Improved primary text contrast to slate-900 and aligned success semantics to the requested emerald palette while retaining dark foreground/background pairs.
- Standardized motion token durations to 100/150/200/300ms and introduced easing tokens.
- Added opt-in classes in `styles/animations.css`; no route or billing workflow receives new animations automatically.
- Kept the shared Button/Input/Badge component APIs unchanged. Shared CSS uses smaller hover shadows and a disabled opacity token. Added `.numeric-negative` as an explicit presentation class for features that already classify a value as negative; no business status logic was changed.
- Kept existing Sinhala font configuration and Google Fonts loading; no font files were downloaded or installed.

## Files changed

- `frontend/src/styles/tokens.css`
- `frontend/tailwind.config.js`
- `frontend/src/styles/index.css`
- `frontend/src/styles/animations.css` (new)
- `frontend/src/main.tsx`
- `frontend/tests/m1-theme-foundation.test.mjs` (new database-free static contract test)
- M1 documentation files listed in `README.md`

No backend, API, database, business logic, page workflow or package manifest changed.

## Components affected

Shared buttons, inputs, disabled inputs, table numeric helpers and token-backed Tailwind color/font/radius/shadow utilities. Component props and event behavior were not changed. Deeper standardization of forms, tables, feedback and page-level styles remains M3 or later.

## Before/after evidence and limits

Before: the token file already defined light theme, semantic aliases, focus, spacing, shapes, shadows and three motion durations; Tailwind duplicated brand hex values and font strings.

After: Tailwind references CSS variable tokens; extra interaction/layer/font/disabled-state tokens exist; success and primary text tokens were adjusted; motion primitives are explicit and reduced-motion aware.

An isolated Vite build produced a shared CSS asset of 117.78 kB raw / 20.77 kB gzip. M0 had observed an existing local artifact around 116.76 kB raw, but the older artifact source revision was unknown. The values are not a controlled before/after comparison. No browser visual, contrast matrix, screen-reader, print, offline font, or production artifact verification was performed.
