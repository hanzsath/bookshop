# M9A — Application-wide frontend audit

**Status:** Source inventory complete; browser-dependent findings remain unverified.
**Evidence date:** 2026-12-02.
**Scope:** Existing M0–M8 frontend and documentation. No runtime, backend, database, or production inspection.

## Inventory reviewed

- Global styles: `frontend/src/styles/index.css`, `tokens.css`, `animations.css`, and Tailwind 3 configuration.
- Shell and shared UI: `App.tsx`, `Layout`, `Header`, `Sidebar`, `RouteContent`, global search, shared controls, modal, toast, and empty-state components.
- Page styles and route modules for the routes registered in `App.tsx`; page-scoped CSS remains separate from page behavior.
- Existing database-free presentation, route, permission, business-regression and optimization tests.
- Vite configuration and frontend package scripts. `App.tsx` uses lazy page imports; Vite 6.4.6 build config has no custom chunking or minification changes. Package scripts include test/build/dev/preview and no lint script.
- M0–M8 modernization docs, including prior accessibility, CSS, performance, route inventory, risk, and validation records.

## Findings by severity

Severity here means frontend regression priority, not a formal WCAG conformance result.

| Severity | Finding | Evidence and confidence | M9 treatment |
|---|---|---|---|
| Critical | None confirmed by this source-only review. | Source review only; not a security or runtime audit. | None. |
| High | None confirmed by this source-only review. | Source review only. Existing route guards, billing workflows, and authorization checks are not changed in M9. | None. |
| Medium | New Sale quantity input explicitly uses `outline-none` and only `focus` styling, with no `focus-visible` selector on the input. This can leave keyboard focus less distinct than the adjacent quantity buttons. | Direct source finding in `NewSalePage.tsx`; actual rendering/contrast is unverified. | Add a page-scoped `:focus-visible` style and a source regression test. |
| Medium | Attendance, Salaries, and Exports apply page-entry animations on route mount. These repeat on navigation and are unnecessary for operational pages. | Direct source finding in `AttendancePage.css`, `SalariesPage.css`, and `ExportsPage.css`; the user-visible impact requires browser verification. | Remove only these entry animations/keyframes; retain interaction motion and reduced-motion handling. |
| Low | Motion durations and CSS declarations are authored in multiple files; a source scan found 91 `!important` occurrences and 444 hex-color occurrences in frontend CSS. These increase cascade/palette maintenance cost. | Direct text-scan counts (hex matches are occurrences, not unique colors); not all declarations are duplicates or removable. Existing print behavior is sensitive. | Do not broadly normalize or remove overrides. Make only the scoped motion cleanup. |
| Low | `App.tsx` has no wildcard/not-found route. | Direct route-source finding; the fallback behavior in the surrounding host is unverified. | No route behavior change in M9; retain as a follow-up. |
| Low | Vite emits a largest entry JavaScript chunk of 284.85 kB raw / 89.67 kB gzip and main CSS chunk of 119.60 kB raw / 21.04 kB gzip in the captured baseline build. | Reproducible isolated Vite build under the current environment; not a runtime performance metric. | Compare with an equivalent isolated build after M9; no speculative bundler changes. |

## Browser-dependent items (not confirmed)

- Overflow, control overlap, sticky regions, safe areas, mixed English/Sinhala shaping, actual text/background contrast, focus visibility, dialogs, tables, and print at 1920×1080, 1366×768, 1024×768, 768×1024, and 390×844.
- Keyboard workflow, barcode behavior, screen-reader announcements, and assistive-technology dialog behavior.
- Runtime rendering cost, interaction latency, and Core Web Vitals. No browser profiler or Lighthouse data was available or generated.

These are not reported as defects without browser evidence. M9 source changes are limited to the two medium-priority findings above; all other audit items are documented as unverified or follow-up work.
