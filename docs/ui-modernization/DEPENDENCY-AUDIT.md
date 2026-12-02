# Dependency Audit

Source of truth inspected: `frontend/package.json`, `frontend/package-lock.json`, `frontend/tailwind.config.js`, `frontend/postcss.config.js`, `frontend/vite.config.ts`. No install, audit command, network lookup, or package update was performed.

## Current stack

Runtime dependencies: React 18.3, React DOM 18.3, React Router DOM 7, and `@marsidev/react-turnstile`. Dev dependencies include Vite 6, TypeScript 5, Tailwind CSS 3.4, PostCSS, Autoprefixer, React Vite plugin, and Catppuccin Tailwind plugin. Lockfile is npm lockfile v3. Installed package metadata, where available locally, is not a security or supportability assessment.

Existing UI functionality is largely implemented locally: controls, modal, toast, icons, tables, charts and form logic. No direct package imports for the candidate libraries below were found in the inspected frontend manifests/source searches; absence of an import is not proof that no indirect or generated use exists.

## Candidate assessment

| Candidate | Installed? | Recommendation | Rationale / migration note |
|---|---:|---|---|
| Tailwind CSS v4 | No | **AVOID for initial migration** | Tailwind 3.4 is already configured and used. v4 changes the build/config integration; upgrade only as a separate compatibility project after current styles are consolidated. |
| shadcn/ui | No | **OPTIONAL** | It is a component-source approach rather than a runtime UI framework. Existing primitives are present; selectively adopting patterns may help, but bulk replacement raises visual and accessibility regression risk. |
| Radix UI | No | **OPTIONAL** | Custom Modal already includes dialog/focus behavior. Add a primitive only where a documented accessibility gap cannot be closed with existing code. Adds dependency/chunk surface. |
| Lucide React | No | **OPTIONAL** | `components/icons.tsx` provides local icons. A consistent external icon set could reduce maintenance only if current coverage proves insufficient. |
| Motion | No | **AVOID initially** | Native CSS transitions and reduced-motion rules exist. Avoid bundle/runtime cost absent complex interaction need. |
| Recharts | No | **AVOID initially** | `DashboardAnalytics.tsx` and report charts use custom SVG. Retain unless chart feature complexity warrants library cost. |
| TanStack Table | No | **OPTIONAL** | No dedicated table package; native tables and page-specific behavior are present. Consider only for demonstrable sorting/virtualization needs. |
| Sonner | No | **REPLACE not recommended** | Existing `Toast`/`ToastProvider` supports notifications. Replacing it risks duplicate infrastructure without a measured gap. |
| clsx | No | **OPTIONAL** | Existing conditional classes are mostly composed inline. Helpful if class composition complexity grows; small benefit, still a dependency. |
| tailwind-merge | No | **OPTIONAL** | No obvious merge utility. Useful only when reusable variant APIs need conflict resolution; avoid broad utility churn. |
| Class Variance Authority | No | **OPTIONAL** | Button has simple variants. Current hand-built APIs are adequate; add only for a wider, consistently adopted variant system. |

## Security and compatibility

No vulnerability conclusion is made. `npm audit` and external advisory checks were not run and must be performed under a separately approved dependency review if desired. Keep lockfile reproducibility, Node/npm compatibility and Vite/Tailwind plugin compatibility as M1 acceptance checks. Do not infer safety from current semver ranges alone.

## Minimal recommended stack

Keep React, TypeScript, Router, Vite, Tailwind 3, PostCSS/Autoprefixer, custom CSS variables, existing icons, chart code and Toast. First standardize tokens and component use. Reassess optional packages only after specific requirements are documented and bundle impact measured.
