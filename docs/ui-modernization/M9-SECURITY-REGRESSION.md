# M9G — Security-sensitive frontend regression review

**Status:** Source-level regression review complete; this is not a backend security audit.

M9 changes are CSS-only plus source-contract tests. No route, authorization, authentication, company, API, submission, financial, or business handler was changed.

Regression coverage and source checks retain:

- Existing `Protected`, Viewer, `AdminOnly`, `PermissionOnly`, and company-permission route boundaries in `App.tsx`.
- Existing Users and Permissions route restrictions.
- Sale void guard against a missing target or duplicate in-flight submission, required void reason, and existing confirmation modal.
- Sale edit `canEdit`, locked/void state, expected revision and submission behavior.
- Stock reduction confirmation guard for destructive changes.
- Salary state confirmation and existing paid/cancelled handling.
- Existing New Sale company confirmation, student/barcode workflow and calculation/submission tests.
- Login credential/session behavior, settings payload safeguards, exports and audit permissions from the existing mocked test suite.

Styles do not grant access: the existing server/API remains authoritative. No production account, secret, business value, record, or API was accessed. Any authorization defect discovered later must be reported separately and approved before backend work.
