# M2 — Application Shell and Navigation

**Status:** Implemented in source and locally validated; not deployed.
**Scope:** Existing shell layout, sidebar, header, dropdown presentation and search result styling only.

## Existing architecture retained

- `App.tsx` owns route registration and authentication/permission boundaries.
- `Layout.tsx` owns the responsive shell, mobile drawer lifecycle, single scrollable main landmark, maintenance banner and route content.
- `Sidebar.tsx` owns permission-filtered navigation groups, collapsed mode, active route selection, settings expansion, collapsed tooltips and mobile close handling.
- `Header.tsx` owns company selection, mobile search, calculator, alerts link and profile/logout menu.
- `GlobalSearch.tsx` owns existing student/barcode invoice lookup, Ctrl/Cmd+K shortcut, keyboard result selection, company scoping and navigation.
- Existing CSS and M1 token/motion files remain the foundation.

## Presentation changes

- Applied M1 neutral page background to the shell/workspace and retained the white sidebar/header surfaces and existing 1600px content cap.
- Refined header with a subtle token-compatible separator shadow; company/avatar decoration now uses neutral and indigo surfaces instead of gradients.
- Company rows retain their existing company-color dots, selected/active state and keyboard focus.
- Search results now share explicit selected and focus-visible styling.
- Existing dropdowns and sidebar labels use the opt-in M1 `motion-slide-in` / `motion-fade-in` classes; reduced-motion rules suppress them.
- Sidebar width transition now uses M1 200ms/ease-out tokens; navigation hover transitions use the 100ms token.
- Existing 44px control/navigation targets, collapsed 72px sidebar, expanded 240px sidebar, mobile drawer, responsive header wrapping and independent scroll containers are retained.
- Profile menu open state receives a clear token-backed border/surface.

No route, label, navigation group, permission, API request, company selection/persistence, search lifecycle, alert count, account action, session/logout, maintenance or business behavior was changed.

## Important existing behavior

The alert control is a link to `/alerts`, not a notification popover/panel. M2 preserves this established behavior and does not invent a new notification interaction. The requested “notification panel” appearance is therefore not applicable to the current component.

## Accessibility

Existing semantic navigation, `aria-current`, `aria-expanded`, company listbox keyboard controls, search combobox/listbox behavior, account menu roles, collapsed link names/tooltips, mobile drawer focus containment, Escape handling, focus restoration, and visible focus rules remain in source. M2 did not change those interaction contracts. Automated source-contract tests passed; visual contrast and assistive-technology behavior are not browser-verified.

## Files changed for M2

- `frontend/src/components/GlobalSearch.tsx`
- `frontend/src/components/Header.css`
- `frontend/src/components/Header.tsx`
- `frontend/src/components/Layout.css`
- `frontend/src/components/Sidebar.css`
- `frontend/src/components/Sidebar.tsx`
- `frontend/tests/m2-application-shell.test.mjs`
- M2 docs in this directory

M1 files already modified before M2 remain modified and were preserved. See the M2 final report/worktree for the aggregate status.
