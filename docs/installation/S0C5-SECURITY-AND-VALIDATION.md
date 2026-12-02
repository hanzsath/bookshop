# S0C.5 security and validation

## Database-free evidence

The first-administrator service accepts an injected adapter and never constructs Prisma. Mocked tests cover eligibility states, identity validation, password confirmation, default cancellation, hidden input, EOF/interruption, transaction lock/recheck ordering, uniqueness checks, Argon2 compatibility, account verification, audit rollback, and serialized concurrent requests. Existing auth, login, permission and S0C.4 tests remain the compatibility suite.

These tests establish only source-level contracts. They do not prove PostgreSQL advisory lock semantics, database isolation, migration compatibility, transaction rollback, unique-index race handling, or account creation against a real schema.

## Audit and authentication safeguards

No actor is fabricated: the bootstrap audit record uses the existing nullable audit `userId` and records an explicit bootstrap actor type. The service never creates a session. The account must use the ordinary login route, including Turnstile and existing session protections. No endpoint, CLI registration, startup hook, default credential or recovery bypass is added.

The shared account validation schema and password hashing helper preserve the existing user-management and login contracts. Argon2 parameters remain the installed library defaults already used by the application. Usernames are not normalized differently from existing creation/login behavior.

## Remaining requirements

Fresh installation stays unsupported until a reviewed adapter can prove the S0C.3 prerequisite baseline, complete migration ledger, final schema fingerprint, attestation, S0C.4 system definitions and empty account/business state. A later owner-approved disposable PostgreSQL 16 verification must test initialization, first-admin creation, audit failure rollback, two concurrent setup requests, duplicate username races, cancellation/retry, and normal Turnstile-protected login. No production database may be used. S0C.6 may address generic business configuration only after this bootstrap contract is reviewed; it must not imply that this source-only path is executable.
