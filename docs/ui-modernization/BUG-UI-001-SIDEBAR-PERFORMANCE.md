# BUG-UI-001 — Sidebar collapse/expand performance

**Status:** Implemented, locally validated, deployed and accepted by the owner. Independent browser performance profiling remains outstanding.

## Owner report

The owner reported that sidebar collapse and expansion felt laggy and visually uneven in the deployed application. The existing sidebar design was accepted and remains unchanged.

The owner later confirmed deployment and acceptance of the sidebar fix. The owner reports the production frontend build processed 157 modules in 4.95 seconds and production HTTPS returned HTTP 200. These are owner-provided release facts, not an independently measured sidebar performance trace.

## Source-confirmed causes

1. Desktop `open` state lived in `Layout`. Toggling it rerendered the full shell subtree, including Header and the active route, despite only the Sidebar needing the state.
2. `DashboardBars` subscribed to `ResizeObserver` and committed each changed pixel width to React state immediately. The sidebar width transition changed available chart width over successive frames, which caused repeated SVG viewBox/path/label calculations while the transition ran.
3. Expanded labels were conditionally mounted with both `.sidebar-content-in` and shared `motion-fade-in` classes. The sidebar-specific 220ms entrance rule took precedence in the stylesheet cascade, so expanding repeatedly replayed that animation for brand copy, group headings and navigation labels.

No `transition-all` declaration, sidebar local-storage operation, or workspace transition was found. Main content follows the sidebar through the existing flex layout. The ResizeObserver callback is the only dashboard chart width subscription found in the inspected analytics component. These are source findings; no browser performance trace was available, so this is not a measured runtime profile.

## Change

| Concern | Before | After |
|---|---|---|
| Toggle state | `Layout` state; toggle rerendered shell and route descendants | State is owned by the persistent `Sidebar`; toggle rerenders its own navigation subtree only |
| Sidebar sizing | 240px expanded / 72px collapsed via `w-60` / `w-[72px]` | Same dimensions; explicit `width`, `background-color`, `border-color`, and `transform` transitions |
| Transition | 200ms shared duration with the previous ease-out token; transition property supplied by Tailwind classes | 200ms `--motion-standard`, `cubic-bezier(0.2, 0.8, 0.2, 1)`, defined together in Sidebar CSS |
| Chevron | Separate 200ms Tailwind transform easing | Uses the same 200ms duration and easing as the sidebar |
| Expanded labels | Repeated 220ms entrance animation (plus shared motion class) on each mount | No entrance animation; truncation and stable icon sizing remain |
| Chart resize | Every observed pixel width immediately set React state and rebuilt chart geometry | Resize updates coalesce until 100ms after the last observer notification; SVG scales to container while settling, then geometry is measured and updated |

Sidebar state remains local to the same mounted component as before; no storage or persistence behavior was added. The desktop width, mobile drawer behavior, role/permission filtering, active route, settings submenu, tooltip, keyboard/focus behavior and accessible labels remain unchanged. `prefers-reduced-motion` continues to disable sidebar transitions and indicator animation.

## Performance evidence

The source establishes the removed parent rerender path and that chart-width updates are coalesced with cleanup. It does not provide browser frame-time or interaction-latency measurements. The isolated Vite build succeeded with 157 transformed modules; build size/duration is not a sidebar runtime benchmark.

## Validation

- Focused shell, sidebar, dashboard and performance-contract tests: passed.
- Full database-free frontend suite: **302 passed, 0 failed** (owner-confirmed latest baseline; BUG-UI-001 validation record).
- TypeScript no-emit: passed.
- Tailwind CSS 3 compilation: passed.
- Isolated Vite build: passed at `/tmp/bookshop-ui-sidebar-fix-build`, 157 modules.
- `git diff --check`: passed before commit.
- Browser performance profiling: not independently performed. Owner visual acceptance covers the deployed sidebar behavior; it does not establish frame timing or an independently profiled smoothness result. No browser or dependency was installed for this finalization task.

## Rollback

The owner has approved and accepted the deployed fix. If a later source rollback is authorized, revert only the scoped BUG-UI-001 commit after inspecting its file list, or restore only the documented changed files. Preserve all other commits and local files. The owner identifies `frontend/dist.backup-sidebar-20261202-085121` as the retained pre-fix backup; presence is verified read-only, contents are not hash-verified. Follow the separately approved deployment recovery procedure before any production restore.
