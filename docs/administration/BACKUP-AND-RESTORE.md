# Backup and restore planning

This is a generic runbook outline, not an executed or verified recovery procedure. No PostgreSQL restore has been verified for this repository.

## Plan

Define recovery point and recovery time objectives with the business owner. Back up PostgreSQL consistently using an approved PostgreSQL backup method, and preserve persistent logo uploads and deployment configuration separately. Encrypt backups in transit and at rest, restrict access, retain off-site copies, and monitor job success. Keep secrets separate from backup artifacts and ensure backups do not enter Git.

For a disposable independent test only, a DBA may use `pg_dump --format=custom --file=<protected-path> --dbname=<isolated-url>` and inspect the archive with `pg_restore --list <protected-path>`. These commands are examples only and were not run. Do not put credentials in command history or use production URLs in tests.

## Restore drill

1. Obtain explicit authorization and select a separate isolated PostgreSQL target.
2. Verify backup identity, checksum/signature and age using the organization's procedure.
3. Restore only to that approved target with a reviewed `pg_restore` procedure; never point a test restore at production.
4. Verify schema compatibility, application startup and approved synthetic/business invariants without exposing personal data.
5. Record results, duration, exceptions and cleanup approval. Preserve original backups.

Archive listing does not prove a successful restore. The project's historical audit reported archive files but no verified full restore; current state has not been rechecked in S0.
