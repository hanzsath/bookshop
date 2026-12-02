# Administration

Administrative links depend on role and permissions. Server checks remain authoritative.

- **Companies** (`/companies`): review company records and use existing create/edit/activation actions where authorized. Company identifiers, settings and scoping are managed by the server.
- **Users** (`/users`, `users:manage`): create or edit accounts, manage activation and use existing password/admin actions. Never share credentials or create real users for testing.
- **Permission Manager** (`/permissions`, existing admin/superadmin role restriction): inspect current permission definitions and assignments. Protected roles/actions may be locked. Do not grant broad access without approval.
- **Settings** (`/settings`, `settings:edit` or existing Other Invoices settings grant): configure the business name and optional contact details, logo, and the existing structured Other Invoice bank fields. Save actions may affect future documents. New Other Invoices require a configured business name; older invoices keep their stored snapshot. Verify bank details and logo before saving.
- **Audit Log** (`/audit`, `audit:view`): review events; records are not editable through this guide.
- **Maintenance**: status and access are controlled by the instance administrator. Do not use maintenance controls as a routine workaround.

Keep an independent record of approved administrative changes according to local policy. This repository does not supply default administrator credentials.
