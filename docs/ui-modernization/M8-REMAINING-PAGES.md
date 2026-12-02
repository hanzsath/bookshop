# M8F — Item Sales Summary and remaining pages

**Status:** Presentation changes complete; regression validation follows in M8I.

## Item Sales Summary

- Existing period/company/item filter controls align with shared sizing, focus and surface tokens.
- The company picker and quantity matrix use the established light surfaces and focus treatment.
- Existing company/SKU sticky columns and horizontally scrollable table remain intact.

## Preserved contracts

No metric, quantity calculation, query builder, custom date validation, Asia/Colombo handling, company selection semantics, admin role restriction, sort/search behavior, API path, filename, PDF or XLSX export changed. No new report/metric was introduced. Route inventory found no additional unaccounted remaining operational page; M0–M7 operational pages are explicitly outside M8 redesign scope.

## Changed files

- `frontend/src/styles/ItemSalesSummaryPage.css`

See [M8 validation](M8-VALIDATION.md) for role, query and export checks.
