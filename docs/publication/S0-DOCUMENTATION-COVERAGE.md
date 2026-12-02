# S0 — Documentation coverage

## Added or updated

- Root README with project purpose, users, feature scope, technology, architecture, quick-start links, testing, limitations and license status.
- Getting-started installation, configuration, first-run and troubleshooting guides.
- User guide covering login/logout, company context, sidebar collapse/expand, dashboard/search, sales, billing/edit/void, students, inventory, Other Invoices, hand-over exports, employees/salary, attendance, reports, alerts/audit and administration.
- Administrator deployment, security, backup/restore, upgrade and maintenance guides.
- Developer architecture, project structure, source-derived API route inventory, Prisma model summary and test workflow.
- Contribution, security reporting and changelog documents; MIT License and attribution supplied by the owner.
- S0 publication review, coverage and checklist.
- Safer placeholder-only Compose environment example and additional generated dump/report ignore rules.
- Owner acceptance record updated to note BUG-UI-002 deployment/acceptance and its 307 passed, 0 failed source regression baseline, separately from independent browser coverage.

## Explicitly documented limitations

- Fresh PostgreSQL bootstrap and first-admin provisioning are not a verified working procedure. The seed contains inconsistent identifiers; the Compose README expects a schema/current sanitized dump not supplied in the repository.
- Migration history and SQL snapshots are not safely interchangeable; no universal fresh install or upgrade sequence is claimed.
- Generic deployment, restore, install and configuration procedures are documentation only and were not executed. PostgreSQL restore is unverified.
- API reference enumerates literal mounted method/path declarations and points to route schemas; it is not OpenAPI and does not invent payloads.
- No production screenshots or generated live exports are included. User workflows are text instructions from source/UI review, not independent browser tests.
- No security contact address/support SLA is declared. Security reporting uses repository private reporting if enabled or asks maintainers for a verified private contact route.

## Coverage matrix

| Audience | Coverage | Caveat |
|---|---|---|
| New operator | Core workflows, expected effects, permission caveats | Exact behavior varies by access; not browser-tested. |
| Independent installer | Node/npm/PostgreSQL/Compose requirements and config | Bootstrap/admin gaps prevent a complete novice install. |
| Administrator | Generic deployment, security, backups, upgrades and maintenance | Not executed; no verified restore. |
| Developer | Structure, modules, routes, data model, tests | API schemas remain in source; migration bootstrap unresolved. |
| Contributor | Setup, conventions, validation, data safety | No security response SLA. |

All example identities/passwords/data in new docs are synthetic placeholders. No production screenshots or customer/student/employee records are introduced.
