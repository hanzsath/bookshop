# M10 — Rollback guidance

No rollback is requested or performed by this document.

Obsolete local deployment and rollback build artifacts were inventoried for cleanup after owner acceptance, but the removal command was blocked by the execution safety review. Those candidates remain locally; do not assume any is a verified rollback artifact. A future rollback may require rebuilding a previously verified Git revision in an isolated environment, validating it, then using the approved deployment procedure. No Git history was rewritten.

For a frontend release issue, follow the deploying owner's approved release procedure and use a verified prior frontend artifact. Confirm the artifact belongs to the intended release before promotion. Preserve the failed release for diagnosis and do not overwrite or delete retained backups during investigation.

BUG-UI-001 and BUG-UI-002 are frontend-only changes. A source rollback should be scoped to the relevant reviewed commit and must not revert unrelated work. Do not copy an isolated build directly over a live deployment. Any deployment, service operation or production rollback requires separate owner authorization.

Database, backend and schema changes require their own release-specific rollback plan; reverting frontend files does not reverse those changes. No production artifact identifiers or private recovery paths are published here.
