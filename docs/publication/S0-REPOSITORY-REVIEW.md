# S0 — Repository review

**Date:** 2026-12-02. **Scope:** Read-only Git/source/docs inspection plus documentation and safe example/ignore updates. No database/API/production access, installation, migration, deployment or push was performed.

## Repository state

- Branch `main`; remote named `origin` points to the GitHub project path recorded by Git.
- The owner identifies the repository as public; remote visibility was not independently queried during S0.
- Initial worktree clean; `origin/main` was an ancestor of `HEAD`, with 22 outgoing commits and no local divergence on the remote side at inspection (`0 22`). No fetch or push was run.
- The outgoing range changed 227 unique tracked paths. Per-commit subjects, stats and paths were enumerated. The range includes frontend modernization, auth/Viewer/company scoping, sales and Other Invoice behavior, stock rules, reporting, automation, maintenance test tooling, docs and tests.
- Owner-provided release baseline: M0–M9 and BUG-UI-001 accepted; BUG-UI-002 is reported deployed and accepted, with the latest frontend regression baseline at 307 passed, 0 failed. These owner reports are not independent browser or production verification performed by S0.
- The worktree also contains ignored local `.env`, build outputs, backups/rollback artifacts and private local audit/inventory records. These were preserved. Do not copy them into a public commit.

## Findings by severity

| Severity | Finding | Status |
|---|---|---|
| HIGH | `docs/incidents/INCIDENT-001.md` is tracked in the current repository and contains point-in-time production incident counts, deployment verification details and a private rollback artifact path. | Preserved unchanged under the no-deletion boundary. The local `origin/main` tracking ref contains it at `c030529`, so it is not part of this S0 outgoing range and is already present in the remote baseline. Owner/security review is required to decide whether to prepare a sanitized replacement through a separately approved documentation change. Do not republish its details elsewhere. |
| HIGH | A reliable fresh empty-database schema bootstrap and first-admin setup are not established. The deployment guide requires a schema/current sanitized dump that is not included; `backend/prisma/seed.ts` has inconsistent password/hash variable names. | Documented as a blocker; no database or seed command was run. Owner/developer must approve and validate a canonical bootstrap in an isolated environment. |
| HIGH | The 22 outgoing commits mix frontend and backend authorization, billing, stock, reporting and inventory behavior. S0 did not run database-backed, live authorization or production tests. | Full outgoing range is not ready for publication based solely on S0. No history was rewritten. |
| MEDIUM | The compact Other Invoice item-card presentation omits some English names, prices and stock indicators previously asserted by tests. | Existing owner-review decision remains open; no behavior was changed. |
| RESOLVED | Project licensing was previously undecided. | Owner selected MIT and supplied the copyright attribution; root license and package metadata now identify MIT. Third-party notices remain separate. |
| MEDIUM | Browser/assistive-technology/print coverage is incomplete, and PostgreSQL restore has not been verified. | Limitations are documented; no full WCAG or recovery claim is made. |
| LOW | A lightweight pattern scan over added lines in the outgoing history matched placeholder-like environment assignments and loopback IP literals in tests/checklists. | Source review identified these as configuration placeholders or loopback-only examples; the scan is heuristic and is not a guarantee of absence of secrets. No matching value is reproduced here. |

## Review coverage and method

The 22 outgoing commits and 227 unique paths were enumerated. Source review targeted authentication/session and permission boundaries, Viewer restrictions, company filtering, invoice/sale and stock paths, dashboard/report date behavior, export generation, automation auth, migrations/test tooling and M0–M9/BUG-UI-001/002 changes. Prior milestone source tests and acceptance records were read as supporting evidence. The review did not execute SQL, database, host, network or production tests and is not an exhaustive independent accounting/security audit of every changed line.

Current tracked sensitive-production evidence under the incident document is distinguished from ignored local evidence. `docs/audits/` and most historical inventory reporting notes are locally ignored by `.git/info/exclude`; local environment files and deployment artifacts are ignored by `.gitignore`. They remain untouched.

## Public safety disposition

No secret value is printed or copied into new documentation. A heuristic scan did not confirm a credential in the outgoing range, but the full-history review is not a cryptographic secret scan and must not be interpreted as certification. Because a production-specific incident record is already in the public baseline and the fresh installation path is incomplete, the original 22-commit mixed application range and the new S0 commits are **not ready to publish** until the blockers are reviewed. S0 itself will not push or rewrite history.
