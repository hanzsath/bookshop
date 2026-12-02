# Shared Component Inventory

Evidence: `frontend/src/components/ui/`, `frontend/src/components/`, `frontend/src/styles/index.css`, and page imports. “Adoption” is not assumed to be complete just because a primitive exists.

| Category | Existing implementation | Opportunity |
|---|---|---|
| Buttons | `components/ui/Button.tsx`, global `.btn-*` classes | Standardize all pages on documented variants, focus/disabled states; verify native type behavior per form |
| Inputs | `components/ui/Input.tsx`, `.form-input` styles | Reuse for labels/errors/hints; unify native/custom selects and date inputs |
| Icon buttons | Local `icons.tsx`, inline Tailwind button patterns | Add a shared accessible wrapper only if it reduces repeated label/target handling |
| Search | `GlobalSearch.tsx`, per-page search fields | Keep global invoice lookup separate from page filters; align clear/loading/empty states |
| Select/date controls | Page-native elements and custom filter controls | Normalize sizing and label/error patterns while retaining date semantics |
| Dialogs | `components/ui/Modal.tsx`, feature-specific billing modal | Use common focus/escape/backdrop behavior; audit each dialog for destructive confirmation |
| Badges/status | `Badge.tsx`, semantic tokens and page-specific labels | Establish semantic variants and text labels; never convey state by color only |
| Empty states | `EmptyState.tsx`, page-specific empty copy | Adopt consistently without hiding filtering/error distinction |
| Toast/feedback | `Toast.tsx`, inline errors and banners | Standardize urgency and live-region behavior; preserve maintenance banner distinction |
| Page headings | `PageHeader.tsx` and CSS plus custom headers | Align hierarchy/actions and responsive wrapping |
| Statistic cards | `StatCard.tsx`, page-specific metrics | Reuse visual primitives while preserving metric semantics/permission visibility |
| Tables | Native tables and `.table-base`, local table CSS | Shared wrappers for overflow, caption, density, sticky header and responsive affordance; avoid abstracting business columns |
| Pagination/filter toolbar | Page-specific implementations | Reuse layout primitives, not business-specific filter state |
| Sidebar/header/company switcher | `Sidebar.tsx`, `Header.tsx`, shell CSS | Keep role visibility and company-switch lifecycle intact |
| Charts | `DashboardAnalytics.tsx`, custom SVG/report charts | Standardize accessible summary/labels and sizing; no chart dependency required yet |
| Tooltip/dropdown | Local CSS and inline patterns | Audit keyboard escape/focus and touch fallback; adopt shared primitive only for common cases |
| Skeleton/loading | Inline loading copy/spinners and route fallback | Standardize lightweight skeletons with reduced-motion and screen-reader status |
| Command palette/tabs/slide-over | No general shared primitive identified | Defer unless product need emerges; avoid speculative component additions |

## Suggested eventual library organization

Adapt rather than force a directory reshape: keep existing `components/ui`, `components`, `pages`, `lib`, and `styles`. If there is a concrete benefit in a milestone, add narrowly scoped `components/layout`, `components/feedback`, `components/tables`, or `components/charts`; avoid moving all files while redesigning them. Keep feature logic in existing page/helpers until a reusable boundary is proven.

## Acceptance principles

- Preserve existing props/semantics or provide migration adapters.
- Every icon-only action has an accessible name.
- Inputs retain labels, hint/error associations and native semantics.
- Tables keep headers, numeric alignment, overflow access and export actions.
- Dialogs preserve focus containment/restoration and cannot bypass authorization.
- Shared styles do not override feature-specific status meaning or print output.
