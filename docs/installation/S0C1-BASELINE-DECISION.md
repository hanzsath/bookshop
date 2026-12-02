# S0C.1 — Baseline decision and owner-specific fallback review

## Canonical baseline decision

No executable canonical SQL baseline was created in S0C.1. The source differences can be inventoried, but the migration-tracking contract cannot be safely reconciled from the repository alone.

The 13 existing Prisma migrations are incremental changes from a pre-existing schema. A current-final baseline would include changes in those migrations (for example permission tables, barcode/snapshot/garment columns and final stock constraints). Running `prisma migrate deploy` against that baseline would then replay DDL/data migrations that expect earlier shapes, and some would fail. Automatically marking all 13 migrations applied would create a false migration history and is not authorized. The manual `add-item-color.sql` and `add-user-preferences.sql` changes further lack a defined place in that ledger.

This is the explicit S0C.1 stop condition: do not publish or execute a “canonical” schema that has no safe path into subsequent upgrades. S0C.2 must decide and design a bridge that preserves existing installations and creates a coherent ledger for fresh installations, without rewriting historical migration files or inventing applied records. Options to evaluate include a reviewed new baseline plus an explicit migration-ledger bridge, or a separately versioned fresh-install chain with a documented convergence mechanism. Neither is selected here.

No database reset or repair procedure is proposed. Existing targets must be treated as upgrades and identified by an approved procedure; fresh schema material must only ever target a verified empty isolated database.

## Organization-specific fallback review

Source inspection confirms that the business-profile fallback is consumed in these workflow categories:

- Settings API response when the `business_info` setting is absent or partial.
- Sale invoice PDF business identity and PDF metadata.
- Other Invoice creation/config preview when settings are absent; created invoices snapshot that identity, and PDF/Excel detail uses the stored snapshot.
- Sales/report PDF and Excel branding/author information.
- Inventory report PDF branding, metadata and filename.
- Item export/report branding and stock-addition PDF output.

Affected source files identified include `backend/src/modules/settings/routes.ts`, `sales/bill-pdf.ts`, `other-invoices/routes.ts`, `reports/sales-pdf.ts`, `reports/sales-by-company-pdf.ts`, `reports/exports.ts`, `reports/routes.ts`, `items/routes.ts`, `stock/stock-addition-report.ts`, and `inventory-reporting/pdf/{http,shared,filenames}.ts`. Some routes use only the business name; settings and stock/item responses may also use fallback contact fields. The values themselves are deliberately not reproduced here.

Changing those defaults could change visible settings, generated document branding, metadata or filenames in an existing installation when its setting is absent or incomplete. It could also affect new Other Invoice snapshots. S0C.1 therefore made no application-source changes.

For a fresh installation, setting owner-provided `business_info` before invoice/report use avoids relying on the fallback for configured identity. However, source still has fallback paths, so the fresh install cannot be considered generic merely because the database starts empty. Other Invoice creation also has a fallback invoice prefix while requiring a configured salesperson. An empty/generic fallback is not confirmed safe across every PDF/export presentation; blank names may affect document readability, metadata and filenames. Owner review and a separate behavior-preserving remediation proposal are required before changing these defaults.

## Proposed separate remediation for owner review

1. Confirm which existing installations rely on fallback values and whether they should retain legacy output.
2. Define a generic neutral display fallback and filename prefix policy for unconfigured fresh installs, without exposing organization identity.
3. Ensure any first-run state clearly prompts an owner to configure business identity before creating invoices or exports; do not weaken existing authorization or submission checks.
4. Add mocked tests for configured, missing and partial settings across settings, invoice PDF/Excel metadata and report filenames.
5. If preserving existing application behavior is required, use an explicit versioned “legacy defaults” compatibility decision rather than silently changing the shared fallback.

This is not implemented or approved by S0C.1.

## S0C.2 follow-up

S0C.2 selected a proposed prerequisite-baseline plus preserved Prisma-history strategy. It uses a separate checksum marker rather than adding a baseline row to `_prisma_migrations`. The exact baseline SQL and marker/migration implementation are still pending; see [S0C.2 migration strategy](S0C2-MIGRATION-STRATEGY.md) and [ledger contract](S0C2-MIGRATION-LEDGER-CONTRACT.md). Fresh installation remains unverified.
