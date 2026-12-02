# M10 — Git publication record

## Local repository handling

Scoped local commits were created after review of staged file lists and diffs. Private audit/inventory evidence and generated deployment artifacts were kept out of those commits. The owner later authorized a local BUG-UI-002 commit; no push is included in this record.

Repository state changes over time. Do not rely on historical ahead/behind counts in this document; inspect the current branch, worktree and tracking reference before any publication decision.

## Publication gate

No push is authorized by this record. Before publication, review the exact outgoing commits and staged files for intended scope, credentials, personal/business records and operational details. Confirm repository visibility and policy, fetch the target branch, verify divergence, and stop if history differs or requires a protected workflow. Do not use force push or rewrite history without separate explicit authorization.

Private evidence and local build/rollback artifacts are not source documentation. Keep them excluded and preserved according to the owner's retention policy.
