# S0 — Publication checklist

## Ready in this local documentation change

- [x] Root README links to task-specific guides.
- [x] Configuration names traced to source/Compose.
- [x] No license chosen without owner approval.
- [x] Fresh-install and seed limitations stated.
- [x] Compose example uses obvious replacement placeholders.
- [x] Dump/backup/generated-report ignore patterns reviewed.
- [x] No database, production API, deployment, restart or push performed.
- [x] Owner-provided BUG-UI-002 deployment/acceptance recorded without claiming independent browser coverage.

## Blocked before public-history publication

- [ ] Owner/security review of production-specific details already present in tracked `docs/incidents/INCIDENT-001.md`; preserve original evidence and decide on a separately approved sanitized public version. Do not rewrite history automatically.
- [ ] Complete line-by-line human review and owner approval of the 22 outgoing mixed-scope commits; S0's path inventory and focused source review do not certify every line.
- [ ] Resolve the empty-database schema bootstrap and first administrator workflow in an isolated approved environment, then update installation instructions from verified steps.
- [ ] Decide whether the compact Other Invoice card omission of English item name, price and stock indicators is accepted.
- [ ] Owner selects/approves license and confirms ownership/third-party asset terms.
- [ ] Confirm the owner still intends the GitHub repository to remain public and approves the treatment of existing public production-specific evidence; re-run a secret/privacy scan on the exact publication range.

## Future publication procedure (not executed)

After the owner clears every blocker: inspect staged paths and complete diffs; confirm no ignored/private files are staged; review all outgoing commits and current remote divergence; run only approved tests; create scoped commits; fetch the target branch and stop on divergence; obtain separate explicit push approval; publish normally without rewriting history or force push; verify remote state. Do not publish this range based only on the current S0 report.

No push is authorized by S0.
