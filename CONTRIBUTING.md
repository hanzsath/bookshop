# Contributing

## Setup

Read the [installation limitation](docs/getting-started/INSTALLATION.md) first. Use an independent development environment, Node 24, npm and the committed backend/frontend lockfiles. Do not connect development tools to production data. The fresh database/bootstrap path requires owner/developer resolution before a full instance can be initialized.

## Workflow

1. Create a topic branch from the reviewed target branch.
2. Keep changes focused and preserve existing company, permission, stock, financial and audit rules.
3. Use existing TypeScript, React, Express, Prisma, Tailwind and separate CSS conventions.
4. Add or update tests using synthetic fixtures. Clearly separate database-free tests from tests requiring a database, network or host access.
5. Run relevant existing tests, TypeScript checks and builds; report unrun checks and why.
6. Submit a pull request describing behavior, risk, validation and migration/rollback implications.

Commit messages in this repository commonly use conventional prefixes such as `feat`, `fix`, `test`, `docs` and `chore`; this is an observed convention, not a required tooling gate.

## Data and security rules

Never commit passwords, tokens, private keys, `.env` files, production configuration, database dumps, generated live reports, or real student/customer/employee/invoice/financial information. Use placeholders and synthetic records. Do not include private audit evidence or production screenshots. Do not weaken tests to make a change pass. Report suspected security issues privately using the process in [SECURITY.md](SECURITY.md), not a public issue.

Project-owned material is licensed under MIT; see [LICENSE](LICENSE). Contributions are submitted under the same license, subject to applicable law and the contributor's authority to contribute the material. Third-party assets retain their separate notices; do not assume project terms replace them.
