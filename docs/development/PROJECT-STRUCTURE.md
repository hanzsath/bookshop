# Project structure

```text
backend/                 Express API, Prisma schema/migrations, backend tests
  src/config/            Environment, Prisma and runtime configuration
  src/middleware/        Authentication, authorization, validation and errors
  src/modules/           Domain routes, rules, queries and output projections
  prisma/                Prisma schema, historical migrations and retired seed shim
  src/installation/      Database-free initialization catalog, planner and injected verifier
  tests/                 Database-free tests plus explicitly named integration tools
frontend/                React/Vite application and database-free tests
  src/components/        Shell, shared UI and reusable behavior
  src/pages/             Route-level screens and page styles
  src/lib/                API, auth/company context and pure helpers
  src/styles/             Global tokens, reset, and motion utilities
database/                Historical schema and standalone SQL artifacts
deployment/              Compose/Caddy example and operational notes
docs/                    User, admin, developer and milestone documentation
```

There is no root package manifest. Backend and frontend have independent lockfiles and scripts. Treat `database/` SQL and `backend/prisma/` migrations as historical/versioned material; do not apply without a release-specific schema plan.
