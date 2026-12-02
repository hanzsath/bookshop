# S0C.4 — Versioned system definitions

## Status

Source-level catalog and verification logic are implemented. They do not connect to a database and do not write records. Fresh installation remains **unsupported and unverified** pending an adapter, an approved bootstrap runner, and isolated PostgreSQL 16 verification.

## Authoritative definitions

`backend/src/lib/system-authorization-definitions.ts` is now the shared runtime source for the four existing roles, 20 permission identifiers, five company-scoped permission identifiers, and the protected `users:manage` permission. Runtime authorization and management import these definitions; the initializer does not maintain a second permission or role list.

`backend/src/installation/system-definitions.ts` exposes catalog version 1. Its deterministic catalog has 4 roles, 20 permission definitions, and 49 allow role defaults. Permission metadata uses the existing runtime role map: `module:action` identifier, company scope for the existing five company-scoped permissions, and `users:manage` protected. Protected `users:manage` has no stored role-default row; runtime retains its explicit superadmin-only protected behavior. The catalog SHA-256 covers canonical JSON of version, sorted roles, sorted permission definitions, and sorted role defaults.

Historical Prisma migrations own creation of these records: the permission foundation defines the original permissions and role defaults, followed by the existing `sales:edit` and `items:view` migrations. The fresh-install verification module checks those records after the migration chain. It does not insert, update, delete, or repair them. Any missing or mismatched record is partial/conflicting state and is refused.

## Owner configuration and business data

Company identity, memberships, administrator identity, business profile, address, telephone and bank information are owner-configured. No organization-specific profile value, bank details, settings, invoice counter, or packing/currency default is created by this module. Existing application behavior remains responsible for lazy counter creation in invoice workflows. Students, items, stock, sales, other invoices, employees, attendance, salaries, payments, expenses, sample users and demo companies are excluded.

First-administrator creation is explicitly out of scope and belongs to S0C.5. No username, password, password hash, login session, or recovery account is in this catalog.
