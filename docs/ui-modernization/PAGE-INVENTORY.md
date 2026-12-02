# Page and Route Inventory

Routes are from `frontend/src/App.tsx`; page names/files are source-confirmed. Recommendations are audit proposals, not implementation instructions. Global shell is `Layout`, `Header`, and `Sidebar`. Styling notes reflect source organization and require browser confirmation.

| Route(s) | Page/source | Current notes and modernization focus | Risk / preserve |
|---|---|---|---|
| `/login` | `pages/LoginPage.tsx`, `LoginPage.css` | Eager-loaded; custom styled auth form; review keyboard/error/loading states | High security; preserve session and anti-bot flow |
| `/` | `pages/DashboardPage.tsx`, `DashboardPage.css`, `components/DashboardAnalytics.tsx` | Date filters, custom SVG analytics; clarify density and chart labels | High; preserve date/timezone and metric semantics |
| `/alerts` | `pages/AlertsPage.tsx` | Alert list/presentation | Medium; preserve alert states and access |
| `/companies` | `pages/CompaniesPage.tsx`, `CompaniesPage.css` | Company management and scoped configuration | High; preserve company access/isolation |
| `/students`, `/students/new`, `/students/:id` | `StudentsPage.tsx`, `StudentCreatePage.tsx`, `StudentDetailPage.tsx`, `StudentsPages.css` | List/form/detail split; standardize search, forms and tables | High; preserve company scope and Viewer read-only rules |
| `/items` | `ItemsPage.tsx`, `ItemsPage.css` | Catalogue controls/table; likely dense | High; preserve SKU, price, eligibility and exports |
| `/stock` | `StockPage.tsx`, `StockPage.css` | Stock adjustment/history/alerts; page-specific styling | Very high; preserve signed quantities, validation and transaction flow |
| `/sales` | `SalesPage.tsx`, `SalesPage.css` | Search/filter/list and invoice actions | Very high; preserve permissions and invoice lifecycle |
| `/sales/new` | `NewSalePage.tsx`, `NewSalePage.css`, confirmation modal | Large keyboard-sensitive billing flow with catalogue and bill | Very high; no behavioral change, prioritize workflow tests |
| `/sales/:id`, `/sales/:id/edit` | `BillPage.tsx`, `SaleEditPage.tsx`, `BillPage.css`, `SaleEditPage.css` | Detail/print and edit views | Very high; preserve print, totals, edits/void permissions |
| `/other-invoices`, `/other-invoices/new`, `/other-invoices/:id`, `/:id/edit` | `OtherInvoicesPage.tsx`, `OtherInvoiceCreatePage.tsx`, `OtherInvoiceDetailPage.tsx`, `OtherInvoicesPages.css` | Separate billing flow with stock effects | Very high; preserve invoice and inventory rules |
| `/reports` | `ReportsPage.tsx`, `styles/ReportsPage.css` | Largest stylesheet (2,215 lines observed); complex filters/export/charts | Very high; preserve calculations, scopes and Colombo dates |
| `/reports/item-sales-summary` | `ItemSalesSummaryPage.tsx`, `styles/ItemSalesSummaryPage.css` | Summary-specific page/model | High; preserve visibility and aggregation |
| `/exports` | `ExportsPage.tsx`, `styles/ExportsPage.css` | Export controls | High privacy; preserve scopes/authorization |
| `/employees` | `EmployeesPage.tsx`, `EmployeesPage.css` | Employee management | High privacy; preserve permissions and identifiers |
| `/salaries` | `SalariesPage.tsx`, `styles/SalariesPage.css` | Large payroll UI; 1,253 CSS lines observed | Very high financial; preserve calculations/statuses |
| `/attendance` | `AttendancePage.tsx`, `styles/AttendancePage.css` | Attendance grids/forms | High; preserve payroll inputs and date rules |
| `/users` | `UsersPage.tsx` | User administration | Very high security; preserve access controls |
| `/permissions` | `PermissionsPage.tsx`, `PermissionsPage.css` | Permission management | Very high security; preserve role model |
| `/audit` | `AuditPage.tsx` | Audit log view | High; preserve audit visibility and records |
| `/settings` | `SettingsPage.tsx`, `SettingsPage.css` | App settings and company settings | High; preserve authorization and configuration semantics |
| `/maintenance` | Inline status route + `MaintenancePage.tsx`, `MaintenancePage.css`, boundary/banner | Maintenance status and access | High ops; preserve maintenance handling |
| unmatched path | No explicit wildcard found in inspected `App.tsx` | Add a designed not-found route only after confirming current fallback expectation | Low/medium; verify links and deep-link behavior |

## Routes requested but not separately present

“Hand Over Items” is represented in code by `hand-over-items-model.ts` and related UI/tests; no standalone route/page file was identified in the App route table. It may be embedded in another page; exact placement should be confirmed before planning a separate screen. “Error pages” are primarily inline boundaries/API feedback in inspected routing; no standalone route-level 404 component was found.

Responsive and accessibility behavior are only partially source-verifiable. See `ACCESSIBILITY-AUDIT.md` and `PERFORMANCE-AUDIT.md` for browser validation needs.
