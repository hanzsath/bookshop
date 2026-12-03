# SS6 Release Readiness

## Decision

**CONDITIONALLY READY — OWNER APPROVAL REQUIRED** for a future controlled SS7 decision. SS5 and SS6.1 remain source-only and undeployed; current production is documented as SS4.1. This is not a declaration of production correctness.

No Critical or High source-level security finding was confirmed. SS6-UI-001 is fixed; the investigation group-member response is capped at 500; application logging is covered by a synthetic privacy assertion; exact barcode semantics are explicitly case-sensitive in source under C collation. PostgreSQL execution, actual production indexes/query plans, runtime authorization, reverse-proxy logging, browser rendering and scanner hardware remain unverified.

## SS7 blockers / owner decisions

1. Review the SS6.1 remediation and local commit set; approve any future deployment separately.
2. Verify actual PostgreSQL behavior for C-collation barcode exact/group comparisons and selected query plans.
3. Review actual Caddy/host/Cloudflare/PM2 request logging and retention. Accept it with evidence or separately approve proxy redaction/a future POST read-only endpoint.
4. Approve a read-only runtime verification window and define the permitted account/environment. Authentication was source-audited, but real requests and upstream middleware/logging were not exercised.
5. Confirm deployed SS5/SS6.1 artifact status and owner acceptance before any SS7 deployment; existing deployment record says SS4.1 is live.
6. Confirm the 500-member aggregate response cap is acceptable.

## Proposed runtime verification plan (not executed)

### Requires a database connection / owner approval

- Verify database role/transaction behavior rejects writes in search paths.
- Inspect actual indexes (including student barcode, sale company/student/status, AuditLog entity lookup).
- Run query plans and latency checks for exact/range identifiers, financial/date filters, partial text, company resolution, all four investigations, group expansion, details and audit history.
- Validate large numeric identifiers, leading-zero variants, case variants, and POSIX whitespace values (space/tab/newline and supported Unicode whitespace) against stored data or isolated synthetic DB fixtures.
- Verify duplicate and missing classifications against a reviewed sample.

### May use an authenticated request; approval needed for side effects

- Validate direct endpoint 401/403 and Superadmin access, session expiration and live role changes.
- Inspect whether normal authentication, maintenance middleware, access logs, metrics or tracing write session/last-login/audit records. Inspected `authenticate.ts` only reads the session; verify all live middleware before issuing authenticated requests.
- Confirm response no-store, upstream rate limiting, timeout and query-string redaction.

### Browser/device verification

- Run isolated or owner-approved authenticated browser checks for ordinary and Smart Search, all investigation states, detail return, mobile behavior and errors.
- Test physical scanner input/Enter and validate it cannot activate a stale suggestion or unrelated result.
- Use keyboard-only and screen-reader checks. No browser preview was available during SS6.

Do not run this plan until separately approved. No production API requests were made in SS6.

## Proposed SS7 acceptance checklist

- SS6.1 autocomplete fix and focused tests pass; backend/frontend selected regressions and typechecks pass.
- Owner accepts barcode case semantics, verifies logging/privacy posture and accepts the 500-member response budget.
- Approved runtime checks establish authorization, no-store, read-only behavior, actual query behavior and acceptable performance; measured results are recorded without exposing personal data.
- Browser and hardware scanner acceptance is recorded by the owner.
- SS5 source is reviewed against the intended deployment diff; existing backup and rollback procedure is verified.
- Deployment remains a separate explicit authorization. No deployment/restart is authorized by this SS6 audit.

## Current verification summary

- Backend: 97 individual mocked/database-free tests passed across 15 modules after recount/correction from the prior SS6 report.
- Frontend: 54 individual mocked/source checks passed across six focused files.
- Backend/frontend TypeScript checks and `git diff --check`: passed.
- Staged backend/frontend builds in `/tmp/bookshop-ss6-20261203`: passed; live artifacts untouched.
- Browser/physical scanner: not verified.
- Database, production API, migrations and runtime: not accessed.
- Deployment backups: preserved and ignored by Git. SS6.1 local commits are authorized; no push or service restart.
