# Reports, alerts, audit and exports

## Reports

Open **Reports** (`/reports`) with `reports:view`. Select an available date range/company and report tab, then review its existing limitations notice and filters. Financial totals use current server calculations. Salary/expense inclusion is limited as stated in the interface; do not treat an omitted expense as zero or infer that salary is included in profit. Use existing PDF/Excel actions only after confirming the selected period and scope.

The **Item Sales Summary** (`/reports/item-sales-summary`) is restricted to the existing admin/superadmin roles. It is not a general report permission.

## Alerts and audit log

Alerts (`/alerts`) show existing stock/operational alerts and actions available to your account. Marking alerts read changes their status. The Audit Log (`/audit`) is read-only for users with `audit:view`; use its current date/user/action filters and event details to investigate. Audit entries should not be edited or shared outside authorized staff.

## Exports

Hand Over Items (`/exports`) requires `exports:create`; other report export buttons appear within their respective report permissions. Choose an existing format, date and company filter, preview where available, and save the generated file securely. Exports may contain sensitive business data. Never attach a live export to a public issue.
