# M5 — New Sale and Bill Detail Modernization

**Status:** Implemented and locally validated; not deployed.
**Scope:** New Sale workspace presentation and on-screen Bill detail presentation.

## New Sale presentation

- Kept student information in its existing card/section with consistent token-backed controls, clear selected-student styling, visible errors and existing accessible labels. New/existing mode tabs, student search/registration and barcode inputs are unchanged.
- Retained backend-assigned product background colors and existing contrast selection. Item cards keep SKU, Sinhala name, selected count, Add item affordance, disabled state and the existing 2/4/6/8 density preferences. Catalogue cards still omit prices and stock levels.
- Simplified product feedback to a short hover lift, selected inset outline and visible keyboard focus. Removed the animated traveling conic border, quantity pop animation and repeated section/result/error entrance animations so selection stays immediate. Loading skeleton pulse and existing progress spinners remain; reduced-motion CSS remains active.
- Tightened bill-summary surfaces and clarified the grand-total presentation using the shared light-theme tokens. Quantity inputs, increment/decrement and remove controls retain accessible names and existing 44px minimum hit dimensions. The item list remains an independently scrollable, keyboard reachable region that reveals a newly added row only when needed.
- The mobile submit action respects the device safe-area inset while remaining sticky in the existing summary. Desktop sticky summary behavior and the established breakpoints remain unchanged.

## Bill detail presentation

- Added screen-only hierarchy for invoice identity, parties, status, item table, saved financial summary and actions. The final amount uses the existing saved `grandTotal` field with stronger light-theme emphasis.
- Preserved void status wording, edit visibility, Viewer PDF restriction, existing download path and toast states. Long invoice IDs and mixed Sinhala/English item names remain wrap-safe; the table keeps its independent horizontal scroller.
- No invoice numbering, print markup, `@media print` rules, PDF payload/content or export code changed. New Bill page presentation rules are inside `@media screen`.

## Preserved behavior

M5 does not change request paths, data sources, company/permission checks, student/barcode workflow, catalogue filtering/pagination, item color mapping, grid preferences, stock behavior, quantity behavior, line order, calculation/rounding helpers, packing charge rules, submit payload, duplicate-submit guard, loading/error/empty states, Bill detail values, print/PDF content or navigation.

## Files changed for M5

- `frontend/src/pages/NewSalePage.css`
- `frontend/src/pages/NewSalePage.tsx` (presentation class names only)
- `frontend/src/pages/BillPage.css`
- `frontend/src/pages/BillPage.tsx` (void-status presentation class only)
- `frontend/tests/sale-student-mode.test.mjs` (presentation motion assertion updated)
- `frontend/tests/new-sale-bill-presentation.test.mjs` (new source-contract coverage)
- M5 inventory, validation, rollback, progress and modernization index/roadmap/risk docs

## Visual limits

Source review covers the requested breakpoint rules and interactions, but browser visual verification is unavailable in this environment. See `M5-VALIDATION.md` for the precise blocker and `M5-ROLLBACK.md` for a scoped reversal procedure.
