# First run

## Before starting

Confirm that the installation is independent and uses a new isolated PostgreSQL target. This repository does not yet have a verified empty-database bootstrap or reliable first-administrator provisioning path. Do not follow a guessed seed, `db:push`, migration or SQL sequence.

Have the owner/developer establish and test (outside production):

1. Which schema snapshot or migration baseline creates a clean current schema.
2. How the first superadministrator is securely created without shared/default credentials.
3. How company records and initial settings are provisioned for that instance.
4. How Turnstile is configured for its own development and production origins.

## After a supported account is provisioned

Open the configured app URL and sign in using credentials supplied securely by that instance's administrator. Do not put credentials in screenshots, tickets or public documentation. Verify the intended company selection and role before making changes.

An administrator should configure company settings and access deliberately. Start with a synthetic/test dataset. Confirm permissions and company-scoped visibility before importing or entering real records. Each create, edit, stock, billing, attendance, salary, settings and permission submission may persist data.

## Known first-run limitation

The legacy seed has been retired and exits without opening a database connection. S0C.4 and S0C.5 provide source-only verification and first-administrator contracts, but no database adapter or runnable initializer. No initialization command or database was used during those milestones. See the [S0C.5 first-administrator design](../installation/S0C5-FIRST-ADMINISTRATOR-DESIGN.md); it is not an executable setup command. This remains an owner decision and acceptance blocker for a novice-friendly public installation.
