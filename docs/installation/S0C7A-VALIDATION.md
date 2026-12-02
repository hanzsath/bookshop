# S0C.7A validation

## Source-level checks

The bootstrap orchestrator is exercised only through synthetic adapter fixtures. Tests cover plan-only isolation, authorization binding, target mismatch/recheck, artifact checksum/order/catalog mismatches, installation states, correct orchestration order, cancellation, lock acquisition/loss, concurrent lease rejection, failed stages, administrator pending/resume, safe result fields and invalid transitions.

The test contract does not establish real target identity, advisory/session lock behavior, Prisma migration behavior, SQL transaction atomicity, process interruption recovery or PostgreSQL schema equivalence.

## Verification commands and results

Run from `backend/`:

- `./node_modules/.bin/tsx --test tests/bootstrap-orchestrator.test.ts tests/system-initialization.test.ts tests/first-administrator.test.ts tests/auth-rules.test.ts tests/auth-security.test.ts tests/authenticate.test.ts tests/authorize-role.test.ts tests/permission-management.test.ts tests/permission-evaluator.test.ts` — 95 passed.
- `node --test tests/installation-migration-state.test.mjs tests/prerequisite-schema-contract.test.mjs` — 25 passed.
- `./node_modules/.bin/tsc --noEmit --pretty false` — passed.
- `./node_modules/.bin/tsc --outDir /tmp/bookshop-s0c7a-backend-build` — passed.
- Local Markdown link validation and `git diff --check` — passed.

Historical checksum tests verify all 13 original migrations, the prerequisite baseline and three forward migrations. Catalog tests verify version and fingerprint. No database command, migration, seed, SQL script, Prisma database operation, container, production API, service or application startup was executed. Tests are mocked/source-level and do not establish PostgreSQL behavior.

## Explicitly not verified

- PostgreSQL target attestation and real catalog inspection.
- Whole-bootstrap cross-process locking and normal account-mutation coordination.
- Actual prerequisite/migration commits, rollback boundaries and recovery after process termination.
- Real migration ledger checks and final-schema fingerprints.
- Administrator creation against a database or authenticated login after setup.
- Fresh-install support; it remains unsupported and unverified.
- S0C.6 sales invoice PDF fallback compatibility remains an independent owner-review blocker.
