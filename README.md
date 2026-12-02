# Bookshop Management

Bookshop Management is a web application for bookshops that bill students, track inventory, manage staff attendance and salaries, and produce operational reports. It is intended for bookshop owners, cashiers, inventory staff and administrators operating a configured instance.

## Existing capabilities

- Company-scoped student records, barcodes, sales and billing.
- Product catalogue, stock movements, alerts and hand-over exports.
- Other Invoices with existing print and export actions.
- Employee, attendance and salary workflows.
- Dashboard, reports, audit history, alerts and administration.
- User roles and permission controls, subject to the configured permission model.
- English and Sinhala interface content where provided by records.

The feature list describes source-level application capabilities, not a guarantee that every deployment enables every permission or optional integration.

## Technology and architecture

- Frontend: React 18, TypeScript, Vite, Tailwind CSS 3.
- Backend: Node.js, Express, TypeScript and Prisma.
- Database: PostgreSQL.
- Optional local container topology: Compose with PostgreSQL, API and a Caddy-served frontend. See [`deployment/README.md`](deployment/README.md).

The browser uses the same-origin `/api` path in the container example. The API enforces authentication, permissions and company scope; frontend visibility is not an authorization boundary.

## Installation and documentation

Start with [`docs/getting-started/README.md`](docs/getting-started/README.md). Read the [installation](docs/getting-started/INSTALLATION.md), [configuration](docs/getting-started/CONFIGURATION.md), [first-run](docs/getting-started/FIRST-RUN.md) and [troubleshooting](docs/getting-started/TROUBLESHOOTING.md) guides before initializing data.

- [User manual](docs/user-guide/README.md)
- [Administrator guides](docs/administration/README.md)
- [Developer guides](docs/development/README.md)
- [Testing](docs/development/TESTING.md)
- [Security reporting](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Repository readiness review](docs/publication/S0-REPOSITORY-REVIEW.md)

## Requirements and quick start

Node.js 24 and npm are the versions used by the checked-in container definitions. PostgreSQL 16 is used by the example Compose file. Follow the installation guide for exact, environment-specific steps. **Fresh database bootstrap and initial administrator provisioning are not currently documented as a complete tested path**; see the installation limitation before running migration or seed commands. Never run initialization against a database containing existing business data.

For the frontend-only database-free regression suite, from `frontend/` after dependencies are already available, run `npm test`. This does not start the application or access a database.

## Project status and limitations

The M0–M9 UI modernization and BUG-UI-001/002 fixes have owner acceptance. The owner reported production deployment and acceptance; that is distinct from full formal browser, assistive-technology, print or viewport testing. See [`docs/ui-modernization/README.md`](docs/ui-modernization/README.md).

Important limitations include the unresolved fresh-install bootstrap noted above, incomplete independent browser acceptance, and the lack of verified backup restoration evidence. Optional automation requires separately configured tokens and integration infrastructure. No feature should be considered enabled solely because its page or route exists.

## License

No license file is currently provided. Public visibility alone does not grant permission to use, modify or redistribute this software. See [LICENSE STATUS](docs/publication/LICENSE-STATUS.md); the owner must select and approve a license before reuse rights can be stated.
