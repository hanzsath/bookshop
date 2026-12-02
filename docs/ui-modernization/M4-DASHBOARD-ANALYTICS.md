# M4 — Dashboard and Analytics Modernization

**Status:** Implemented and locally validated; not deployed.
**Scope:** Dashboard presentation, chart grouping and focused regression coverage.

## Presentation changes

- Consolidated the dashboard's page-scoped CSS into readable component rules using M1 light-theme tokens for text, semantic accents, chart axes, borders, surfaces, focus and spacing.
- Tightened metric-card height and spacing while increasing label readability. Financial values remain tabular, wrap-safe and use the existing formatting functions.
- Clarified hierarchy between reporting controls, KPI cards, chart panels, activity details, seller/company comparisons and recent authorized sales.
- Improved chart grid/axis contrast, SVG label size, company/seller comparison list readability, and table overflow on narrow layouts.
- Preserved responsive breakpoints, visible keyboard focus and the reduced-motion override. Dashboard chart labels use Inter with Noto Sans Sinhala ahead of the generic system fallback.
- Added accessible group names to the shared date-range controls and chart containers.
- Clarified that seller/company progress bars compare sales counts. They continue to use existing `salesCount` response values; displayed revenue remains a separate direct value.

## Preserved behavior and data contract

No route, endpoint, request parameter, response field, date default, date-range option, Colombo boundary, retry behavior, permission rule, company filter, metric or calculation was changed. The operational view still omits revenue and monetary fields. Superadmin retains the existing global totals and completed revenue. Existing seller/company pagination, selected seller detail, inventory attention visibility and recent authorized-sales links are unchanged.

No financial growth rate, percentage, comparison series or synthetic chart data was added. Chart geometry continues to render the existing data arrays, and the page continues to use its existing API responses. No backend, database, dependency, production artifact or deployment change was made.

## Files in this milestone

- `frontend/src/pages/DashboardPage.css`
- `frontend/src/components/DashboardAnalytics.tsx`
- `frontend/src/pages/DashboardPage.tsx` (comparison-label wording only)
- `frontend/tests/dashboard.test.mjs`
- M4 inventory, validation, rollback and progress documentation

## Review limits

Static tests, type checking and an isolated build can verify source contracts, not rendered visual quality. Browser visual verification requires a safe preview with mocked fixtures and no database or live business data. Sinhala glyph rendering and assistive-technology behavior remain unverified without a browser session.

See `M4-VALIDATION.md` for exact check results and `M4-ROLLBACK.md` for a scoped reversal procedure.
