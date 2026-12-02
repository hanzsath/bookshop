# M8A — Remaining pages and route inventory

**Status:** Inventory complete before implementation. This records frontend source only; no database or backend was accessed.

## Current route coverage

The authenticated route tree is inside `Protected`, `ViewerRouteBoundary` and the shared `Layout`; access checks below are in addition to those wrappers. There is no wildcard route in `App.tsx`.

| Route | Page / behavior | Existing guard |
|---|---|---|
| `/login` | LoginPage | Public login route; maintenance gate keeps login available |
| `/maintenance` | Direct route placeholder; active `MaintenanceBoundary` renders MaintenancePage outside normal content | Existing maintenance boundary; no route change in M8 |
| `/` | DashboardPage | Protected authenticated route |
| `/alerts` | AlertsPage | Protected authenticated route |
| `/companies` | CompaniesPage | Protected route; admin/superadmin navigation/action restrictions remain page-owned |
| `/students`, `/students/new`, `/students/:id` | Student list/create/detail | M6; create has company permission guard |
| `/items` | ItemsPage | M6; `items:edit` guard |
| `/stock` | StockPage | M6; existing controls enforce current permissions |
| `/sales`, `/sales/new`, `/sales/:id`, `/sales/:id/edit` | Sales, New Sale, Bill, Sale edit | M5–M6; create company permission; existing edit/void checks |
| `/other-invoices` | OtherInvoicesPage | `other-invoices:view` |
| `/other-invoices/new` | OtherInvoiceCreatePage | `other-invoices:create` |
| `/other-invoices/:id/edit` | OtherInvoiceCreatePage edit mode | `other-invoices:create` |
| `/other-invoices/:id` | OtherInvoiceDetailPage | `other-invoices:view`; void action additionally checks `other-invoices:void` |
| `/reports` | ReportsPage | M7; `reports:view` |
| `/reports/item-sales-summary` | ItemSalesSummaryPage | AdminOnly; page/model also limits role navigation/entry to admin/superadmin |
| `/exports` | ExportsPage | `exports:create`; page uses active company and authorized item options |
| `/employees`, `/salaries`, `/attendance` | Administration pages | M7; `salaries:enter` |
| `/audit` | AuditPage | `audit:view` |
| `/settings` | SettingsPage | `settings:edit`, with existing route alias for `other-invoices:settings` |
| `/users` | UsersPage | `users:manage` |
| `/permissions` | PermissionsPage | AdminOnly; company assignment behavior is page-owned |

M0–M7 pages are listed for complete route accounting only; they are outside M8 implementation scope except shared-route consistency review. Login and MaintenancePage do not both correspond to ordinary routes: the maintenance screen is mounted by the global boundary; the explicit `/maintenance` route retains its current checking placeholder.

## M8 page behavior and data contracts

### Other Invoices

The list fetches `/other-invoices` using existing status, query, date range, company context and pagination state. It has completed/void status, detail navigation, void action guarded by permission and required reason, and PDF/Excel export actions. Create/edit loads configuration, items and edit data; uses the existing cents-based subtotal/discount/packing/grand-total calculation and request payload. The configured bank preview is made from the structured fields `bankName`, `bankAccountHolderName`, `bankAccountNumber`, and optional `bankBranch`. It is not a free-text Account details input. Detail displays the saved invoice/customer/company/items/amounts and status, with existing void confirmation and export/print actions. Existing loading/error/empty states and stock warnings are retained. Invoice numbers/counters and PDF/Excel output are not styling scope.

Existing regression coverage includes `other-invoice-create-ui.test.mjs`, `other-invoice-negative-stock.test.mjs`, `billing-company-confirmation.test.mjs`, and shared controls/route tests. The creation tests protect catalogue selection and structured workflow; the stock test protects negative stock behavior.

### Users and Permissions

Users loads `/users`, filters by local search/role/account status, and presents create/edit, activate/deactivate, password reset and delete actions. Existing protected-account and safe-deactivation guards remain. Permissions has global role/permission definitions and company-specific per-user access/effect controls; save/reset actions retain existing payloads and protected/inactive disabled states. No key, role, default or bulk operation is added. Existing relevant tests include `permissions.test.mjs`, `user-deletion.test.mjs`, permission/navigation and route-loading tests.

### Settings

Settings loads/saves business configuration and logo through existing settings endpoints; invoice configuration uses existing prefix, salesperson, email, structured bank name/account-holder/account-number/branch and phone fields under its separate permission. Logo upload/remove keeps existing file restrictions. Maintenance configuration has separate access and an explicit activation confirmation, with safe reload after uncertain save responses. No validation, default, setting key or API payload may change. Existing maintenance/settings behavior is covered in `maintenance-ui.test.mjs` and `maintenance-mode.test.mjs`.

### Alerts, Audit and Exports

Alerts presents the existing alert list/status/actions from its current API and navigation. Audit presents actor/event/time/filter data from existing audit reads; M8 does not write or alter audit records. Exports is the existing Hand Over Items workflow: company-scoped item options, search/selection, max-selected guard, mocked preview and Excel workbook download with selected language. Existing output columns/content and workbook formatting must remain. There are limited module-specific presentation tests; add focused source-contract/style checks without invoking live exports.

### Item Sales Summary

Admin-only view filters existing preset/custom date ranges, companies and item search. Its model uses `Asia/Colombo` semantics and existing `/reports/item-sales-summary` response; existing XLSX/PDF downloads keep the same query and filenames. The table shows quantity by company and total units only. Existing tests include `item-sales-summary-model.test.mjs` and cover query, date validation, company selection, sorting, role boundary and table presentation.

### Login and Maintenance

Login submits existing credentials through the auth/session flow and retains validation, loading and error/configuration states. M8 changes no auth request or redirect. The global maintenance design includes the existing brand header, animated SVG, server-ETA countdown, status/network error states, superadmin acknowledgement and SatHSec footer; it formats dates in Asia/Colombo. M8 preserves the design and logic; only a clearly justified style refinement may be considered. Maintenance is extensively covered by `maintenance-mode.test.mjs` and `maintenance-ui.test.mjs`.

## Existing style files

- Other Invoice list/create/detail: `OtherInvoicesPages.css`
- Users: page currently relies on shared/global utility styles (no page CSS import)
- Permissions: `PermissionsPage.css`
- Settings: `SettingsPage.css`
- Exports: `styles/ExportsPage.css`
- Item Sales Summary: `styles/ItemSalesSummaryPage.css`
- Login: `LoginPage.css`
- Maintenance: `MaintenancePage.css`
- Alerts/Audit: M8 adds separate `AlertsPage.css` and `AuditPage.css` stylesheets; the existing page markup/state remains intact

## Out-of-scope routes also accounted for

The route tree contains all M0–M7 modules named above. M8 does not redesign dashboard, New Sale/Bill, sales, students, items, stock, reports, companies, employees, attendance or salaries. Sidebar navigation remains unchanged. No API route, auth boundary or application route is modified.
