# Local container example

The example binds the web gateway to localhost on port 8080. PostgreSQL and the API are reachable only on the Compose network. Use the localhost hostname in your browser and a Turnstile key pair configured for that hostname. The API uses production cookie settings.

Set these variables in your shell or in a local Compose environment file:

- `DB_PASSWORD` for the disposable PostgreSQL instance.
- `DATABASE_URL` with the Compose hostname `db`, database and username `bookshop`, and the URL-encoded password.
- `SESSION_SECRET` with at least 32 characters.
- `TURNSTILE_SECRET_KEY` and `VITE_TURNSTILE_SITE_KEY` for the local environment.

Start only the `db` service first. Restore a reviewed schema or a sanitized, current test dump into this new database before starting the API and web services. The repository contains incremental migrations and standalone SQL from different points in the deployment history. Applying them indiscriminately to an empty database or stacking them on the SQL snapshot can fail. Create test accounts explicitly if your sanitized dump excludes users.

Existing Other Invoice documents preserve invoiced prices and business and bank fields. Exports continue to use the current logo. Immutable historical branding requires a separate policy decision, including how pre-existing invoices should render.
