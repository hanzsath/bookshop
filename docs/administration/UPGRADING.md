# Upgrading an existing instance

Upgrades are not fresh installations. Never follow empty-database setup steps against an existing system.

1. Identify current application release, Prisma schema, applied migration state and deployment configuration using your approved read-only process.
2. Review every source/migration change and compatibility notes for the target release.
3. Create and verify recoverable database and file backups under an approved plan.
4. Test the upgrade against an isolated copy using an authorized test environment; do not use production for rehearsal.
5. Confirm rollback boundaries for application artifacts and schema changes. A code rollback may not reverse a schema change safely.
6. Schedule an approved maintenance window, release, perform health checks and record the result.

This repository contains incremental Prisma migrations and historical standalone SQL. Do not apply all files indiscriminately or use `prisma db push` as an upgrade procedure. No upgrade sequence is certified by this guide; ask the project owner for a release-specific plan.
