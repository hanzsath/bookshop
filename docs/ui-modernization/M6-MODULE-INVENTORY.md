# M6A — Sales, students, items and stock inventory

**Status:** Source inventory complete before implementation. This is a frontend-only record; no database or backend was accessed.

## Routes and access boundaries

| Route | Page | Existing access boundary |
|---|---|---|
| `/sales` | `SalesPage` | Existing authenticated application route; page applies user/company visibility rules to totals and actions |
| `/sales/:id/edit` | `SaleEditPage` | Page loads the sale and redirects when `canEdit` is false or the sale is void |
| `/students` | `StudentsPage` | Company-scoped student listing; create action is shown only when active company grants `students:edit` |
| `/students/new` | `StudentCreatePage` | Route is wrapped in `CompanyPermissionOnly students:edit` |
| `/students/:id` | `StudentDetailPage` | Existing authenticated detail/history route |
| `/items` | `ItemsPage` | Route is wrapped in `PermissionOnly items:edit`; export affordance retains its existing superadmin restriction |
| `/stock` | `StockPage` | Existing authenticated route; adjustment controls retain their current permission checks |

## Existing workflow and data contracts

### Sales and amendment

`SalesPage` offers All, Completed and Void tabs, search/date filters and pagination. Requests include the active company scope, use abortable loading, and render response totals only when `canShowCompletedSalesValue(user)` permits. Existing row actions navigate to the invoice, export PDF, edit only when `sale.canEdit` and non-void, and void only with `sales:void`. Void is a confirmed action requiring a reason; the existing request and confirmation explain stock return behavior. The page has loading, empty, error/toast and pagination states. Existing financial aggregation is part of the protected contract.

`SaleEditPage` loads sale and item data, rejects non-editable/void sales, and presents student identifiers, lines, quantities, unit prices, packing charge and notes. Its displayed subtotal and grand total derive from existing values; validation, `expectedRevision`, PATCH payload, stale-conflict handling, permissions, saving/saved guards and stock adjustment behavior must remain unchanged.

### Students

`StudentsPage` initializes search from `?q=`, debounces input, scopes the query to the active company, cancels stale fetches and paginates at existing 20/50/100 sizes (default 50). Student number and barcode remain string identifiers; detail navigation and conditional create action are existing behavior.

`StudentCreatePage` posts the existing company ID and trimmed student number, barcode, name, phone, email, address and notes. Student number and barcode requirements, server validation, toast/error and submit guards are protected. `StudentDetailPage` presents the existing student identity/contact/company fields and saved purchase history including saved subtotal, packing charge, grand total and quantities. It retains links to invoices and loading/error states.

### Items

`ItemsPage` locally searches and filters the loaded catalogue, applies existing active/inactive/all, student-billing and stock filters, and sorts using the existing natural SKU order. Existing summary helpers, item colour codes, price precision, available stock and billing status are displayed. Existing create/edit modals, deactivate/reactivate/delete confirmation, low-stock thresholds and optional PDF export remain in scope for presentation only. Export options and superadmin restrictions are preserved. No new fields, categories or rules are allowed.

### Stock

`StockPage` presents the current inventory summary, catalogue stock and paginated movement history, with existing search/filter, stock in/out/set/adjustment actions, reason/status information and confirmations. Preserve opening stock, purchases, returns, sales, void reversals, sale amendments and manual movements as supplied by the existing system. Negative balances are allowed by existing behavior and must not be blocked or reconciled. Adjustment permissions, audit details, validation and API requests are protected.

## Styling and regression evidence

The seven pages already own CSS (`SalesPage.css`, `SaleEditPage.css`, `StudentsPages.css`, `ItemsPage.css`, `StockPage.css`) and use existing PageHeader, Modal, Badge, Button, EmptyState and token styles in applicable views. M6 is an incremental presentation pass; no parallel component system is planned.

Existing focused tests include `sales-bill-presentation.test.mjs`, `sale-edit-presentation.test.mjs`, `sale-edit-validation.test.mjs`, `students-presentation.test.mjs`, `student-lookup.test.mjs`, `item-catalogue.test.mjs`, `item-pdf-export.test.mjs`, `stock-history.test.mjs`, `stock-in-rules.test.mjs`, plus shared responsive/permission tests. The stock tests explicitly protect negative-stock acceptance and history classification. M6 adds presentation assertions without weakening existing contracts.

## Risk boundary

Presentation changes can obscure a permission/action, truncate Sinhala text, or make numeric/negative values hard to scan. No code change may alter request URLs/payloads, calculations, validation, permission checks, confirmation sequence, or stock state transitions. Browser and rendered mixed-script review remain separate from source-level evidence.
