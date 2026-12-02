# M7A — Reports and administration inventory

**Status:** Source inventory complete before implementation. No database or backend was accessed.

## Routes and navigation

| Route | Page | Existing access boundary/navigation |
|---|---|---|
| `/reports` | `ReportsPage` | Authenticated route guarded by `reports:view`; Sidebar report link uses the same permission |
| `/companies` | `CompaniesPage` | Authenticated route; management actions are checked within the page; Sidebar company entry is admin/superadmin-scoped |
| `/employees` | `EmployeesPage` | Authenticated route guarded by `salaries:enter`; Sidebar administration grouping is permission-filtered |
| `/attendance` | `AttendancePage` | Authenticated route guarded by `salaries:enter` |
| `/salaries` | `SalariesPage` | Authenticated route guarded by `salaries:enter` |

## Existing behavior and sensitive workflows

### Reports

`ReportsPage` has Overview, Sales, Profit and Items tabs with start/end date controls, presets, overview grouping and company filtering. It calls existing `/reports/*` read routes with the selected period/company; export buttons use existing PDF/Excel endpoints and retain the current output formats. It has loading skeleton, retry/error, no-data/empty, chart-unavailable, drilldown and unallocated-expense states. Profit visibility is restricted to admin/superadmin users with `finance:view`; report page routing separately requires `reports:view`.

The overview renders source-provided revenue, cost of goods sold, gross profit, paid salary expenses, other expenses and operating-profit availability. Company-level overhead is not allocated: existing copy explains that company-level operating profit/trend is unavailable where expenses cannot be assigned. Keep the existing unallocated and calculation caveats. Do not derive a new profit value or add salary/expenses to a calculation. Sales/Items tabs preserve existing company/date filters, tables, sorting, chart and export actions. Existing report helpers/tests cover period grouping and chart formatting; no database fixtures are involved.

### Companies

`CompaniesPage` loads `/companies`, performs existing local name/code search and active filtering, and derives current active/student-count summaries from the response. Create/edit use existing code, name, packing-charge enablement/amount validation and payloads; edit uses PATCH. Activation toggles active state; delete is confirmed and uses the existing endpoint. Company report exports have an existing date-range modal and request contract. Loading, error/retry and empty states are present. Company IDs, color assignments and company-context behavior are protected. `companies-presentation.test.mjs` covers routes, list columns, search/filter, form payloads/validation, edit/activation/delete, export and permission contracts.

### Employees

`EmployeesPage` loads and locally searches/filters employee rows, sorts employee numbers with `employee-sort.ts`, and shows existing employee data/status, attendance summary and salary history. Create/update/delete/detail use existing employee endpoints and confirmation/validation guards. Route access requires `salaries:enter`; existing field-level and employee status behavior must remain. `employee-number-sort.test.mjs` protects canonical numeric ordering and page-level filtering/sorting. Existing presentation CSS covers small-screen tables, focus and reduced motion.

### Attendance

`AttendancePage` reads the selected month through `/attendance?month=…`, builds local calendar dates and summary counts from existing attendance state/drafts, and writes changed entries through `/attendance/bulk`. States are `FULL_DAY`, `HALF_DAY`, `GARMENT_DAY`, `ABSENT` and not recorded. Switching months with drafts prompts before discarding them; the save action is disabled while loading/saving or with no changes. Loading, load error/retry, empty employees and save toasts exist. Local date construction and month semantics are part of the existing behavior. No dedicated page regression test exists at inventory time.

### Salaries

`SalariesPage` selects a month and combines existing attendance and salary reads. Existing `salary-draft.ts` behavior hydrates missing garment-day counts while preserving saved and paid values. `calculateCents` and `formatMoney` drive current presentation; do not modify them. Existing filters/status counts include not saved, unpaid, paid and cancelled. Paid records are read-only; save/create, status changes, cancellation and deletion are guarded, with confirmation prompts for destructive/status operations. Period/modal transitions protect unsaved drafts. API calls remain `/salaries`, `/salaries/:id/status` and existing delete. Loading, error, empty and validation states exist. `salary-draft.test.mjs` covers draft behavior; no payment is performed during validation.

## Existing styles and tests

Reports use `styles/ReportsPage.css`; Attendance uses `styles/AttendancePage.css`; Salaries use `styles/SalariesPage.css`; Companies and Employees use page-owned stylesheets. Existing tests include report overview/chart helpers, company presentation, employee number sorting, salary draft behavior, permission contracts and generic responsive accessibility. M7 will add presentation assertions for the financial caveat, attendance state controls and salary status/layout without changing any domain helper or API contract.

## Implementation boundary

M7 will make styles and, only if needed for presentation semantics, additive class/ARIA changes. No calculations, state transitions, permissions, requests, validation, date handling, export/print format, confirmation or submission behavior may change.
