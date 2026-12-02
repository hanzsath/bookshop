# M4A — Dashboard and Analytics Inventory

**Status:** Inventory complete; presentation work in progress.
**Evidence date:** 2026-12-02.

## Worktree baseline

The initial M4 status check showed the existing M0–M3 frontend changes and separate untracked maintenance/audit work. `DashboardPage.tsx`, `DashboardAnalytics.tsx`, `DashboardPage.css` and `tests/dashboard.test.mjs` existed in the baseline and had no M4 worktree modifications. No M4 documentation existed. All unrelated files are preserved.

## Existing implementation verified

| Area | Current source behavior |
|---|---|
| Role boundaries | `DashboardPage` renders the operational experience for non-Superadmin users and a separate global Command Center for Superadmin. |
| Data sources | Operational view requests `/dashboard/operational`; Superadmin requests `/dashboard/command-center`. Existing API calls and response fields are retained. |
| Date ranges | Shared DashboardRangeFilter supports Last 3 Months, Today, This Week, This Month and Custom Range. Fresh state defaults to Last 3 Months; custom dates are validated before requests. |
| Timezone | Date defaults, labels and timestamps use Asia/Colombo; backend-reported period labels remain displayed. |
| Metrics | Operational: personal sales today/week/period, permitted-company sales and unique students served. Superadmin: completed/voided sales, students, completed revenue, active sellers/companies and inventory alerts. |
| Financial visibility | Operational markup excludes revenue and sale monetary fields. Superadmin uses the existing completed revenue and seller/company revenue fields. No growth or percentage metrics are present. |
| Charts | Existing SVG charts render hourly, weekly, daily, weekly-aggregate and revenue series. Axis and tooltip formatting is already separated. |
| Comparisons | Seller and company rows show existing counts and revenue. Progress tracks are scaled from sales counts already in the response; labels do not claim a financial share. Existing pagination and seller selection remain. |
| Inventory | Operational inventory attention is conditional on its existing nullable field. Superadmin displays its existing alert count. Both describe unread unresolved alerts. |
| States | Initial loading skeletons, first-load errors with retry, empty chart/list messages, and stale-data refresh states are present. |
| Accessibility/responsiveness | Native date controls, labeled date range, chart title/labels, keyboard-focusable chart points, responsive grids and reduced-motion overrides are present. |
| Tests | Focused `tests/dashboard.test.mjs` covers role separation, date behavior, trend formatting, financial visibility, chart labels and responsive/reduced-motion CSS contracts. |

## M4 implementation plan

- **M4B:** Improve visual hierarchy and compactness through the page-scoped stylesheet; keep metric markup, values, wording, requests and calculations intact.
- **M4C:** Improve chart and comparison readability with token-backed colors, clearer chart surface/axis treatment and safe overflow behavior. Do not synthesize series or percentages.
- **M4D:** Harmonize controls, responsive breakpoints, mixed-script wrapping and motion/focus behavior. Keep the light theme only.
- **M4E:** Run the requested mocked, database-free validation and document its limits. Browser review is conditional on an available safe preview/tool.

Implementation scope is limited to dashboard presentation, its focused tests if a source contract needs updating, and M4 documentation. No API, backend, database, dependency, business calculation or permission changes are authorized.
