# S0C.5 — First superadmin design

## Status

First-administrator eligibility, an injected account service, and an interactive input layer are implemented at source level. There is no production persistence adapter, executable CLI command, HTTP setup route, or startup hook. No account was created. Fresh installation remains **unsupported and unverified** pending the reviewed bootstrap runner and isolated PostgreSQL 16 verification.

## Identity and account shape

The Prisma `User` model requires `username`, `passwordHash`, `displayName`, and `roleId`; email is optional. The existing user-create validation requires a 3–80 character username matching letters, digits, dot, underscore or dash; a 1–150 character display name; optional email using the current email validator; and an 8–200 character password. The first-admin input reuses those identity/password rules. It does not lowercase or trim username/name values because the current create and login flows store and match the username as submitted. An empty optional email follows the existing create behavior and becomes null. Database uniqueness remains exact username uniqueness.

The account is active and linked to the already-existing `superadmin` role through the required `roleId`. No user-specific permission overrides are created. No company, membership, session, password reset record, or recovery identity is created.

## Eligibility

Eligibility requires S0C.4's verified-fresh plan and matching current catalog version/fingerprint, plus the required superadmin role and an empty account inventory. Any superadmin is a refusal regardless of active state. Any ordinary account without a superadmin is an existing-installation recovery case, not first setup. Legacy, partial, conflicting, unknown, schema-unverified, attestation-invalid, migration-invalid, or catalog-incompatible states are rejected. The service rechecks all evidence within the account transaction. It also checks exact username uniqueness again before insert; the existing unique database constraint remains the final collision guard.

The S0C.3 attestation does not persist a separate system-catalog version. The current planner proves that the stored role/permission definitions match catalog version 1; it does not invent a persistent catalog marker. A future catalog change that does not match stored definitions is refused. Version tracking for catalog upgrades needs a separate reviewed contract.

## Company and login compatibility

Source inspection shows login uses active user state, existing password verification, existing role relations, Turnstile verification, the current permission resolver, and normal session creation. Global superadmin permissions and role checks work without a company membership; company-scoped superadmin access has its existing explicit bypass. Therefore first setup does not require or fabricate a company or membership. Turnstile, throttling/security behavior, login routes, session cookies and normal authentication remain unchanged. Setup creates no login session; the new administrator signs in through the existing login flow after installation.

## Audit

The existing audit model permits nullable `userId`, as already used for failed logins where there is no authenticated actor. The proposed successful bootstrap event uses a null actor and a specific `installation.first_superadmin_created` action, records the new user as the entity, and marks the actor type as `installation-bootstrap`. It does not attribute the event to an authenticated user. Audit creation is part of the same transaction, so audit failure aborts account creation.

## Recovery distinction

This process rejects existing accounts and never resets passwords, reactivates users, promotes users, changes role assignments, or reveals existing administrator identities. Existing account management and password recovery remain separate authenticated workflows. A failed or partial account transaction must be reclassified from fresh installation evidence; the source service never repairs partial records.
