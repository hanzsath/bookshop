# Database model and change workflow

The Prisma datasource targets PostgreSQL through `DATABASE_URL`. Schema documentation in this guide is derived only from `backend/prisma/schema.prisma`; no database was queried.

Core model groups include Company; Student and Sale/SaleItem; Item, Inventory, StockMovement and StockAlert; User, Role, PermissionDefinition, company/user permission assignments and sessions; Employee, Attendance and Salary/payment records; OtherInvoice and its item/bank snapshot records; audit and application settings. Relations and constraints in the Prisma schema are authoritative. For example, Student number uniqueness is scoped to company; SKU is unique; inventory is associated with an item; sales link student/company and sale-item rows.

Migration history lives under `backend/prisma/migrations/`; legacy or standalone SQL also exists under `database/` and `backend/prisma/`. These are not one interchangeable ordered migration set. The repository currently lacks a verified empty-database bootstrap; see the installation limitation. Never run `db:push`, seed, migrations or SQL against an existing/production database without a release-specific approved plan and recoverable backups.

When making an approved schema change, update Prisma models, create a reviewed migration using the project's chosen workflow in an isolated development database, test migration and rollback constraints there, and document compatibility. Do not edit historical migrations that may already be applied.
