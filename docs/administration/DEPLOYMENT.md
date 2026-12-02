# Deployment guide

## Architecture

The checked-in local Compose example contains PostgreSQL, an Express API and a Caddy static frontend/proxy. The API and database communicate on the container network; the web port is bound to loopback in the example. For a public installation, terminate HTTPS at a maintained reverse proxy and expose only intended public ports. The API should not be directly exposed when a same-origin proxy is used.

This describes a generic architecture, not a tested production recipe. Choose a supported host, container runtime, firewall and process-monitoring policy for your organization.

## Release preparation

1. Select a reviewed source tag/commit and retain its lockfiles.
2. Resolve the fresh-schema/first-admin bootstrap limitation before an independent installation.
3. Configure instance-specific secrets in a restricted environment file or secret store. Do not copy a production configuration from another installation.
4. Configure HTTPS, exact CORS origin, Turnstile host keys, persistent logo storage and logs.
5. Build and validate in an isolated environment, then release through your organization's reviewed change procedure.
6. Confirm health/readiness and the actual frontend/API pairing after release. Never infer release integrity from a successful frontend build alone.

## Reverse proxy and network

`deployment/Caddyfile` proxies `/api/*` to the Compose API and serves the frontend with SPA fallback. The sample Compose publishes web at `127.0.0.1:8080`; it does not define a public TLS hostname. A separate public proxy or equivalent must provide HTTPS, domain routing, request limits and certificate renewal. Permit inbound traffic only as required; database and API ports should remain private.

Use a domain such as `bookshop.example.com` in your own configuration. Do not copy example origins into production without configuring TLS and Turnstile for that exact host.

## Process, storage and operations

The sample uses containers and health dependency ordering for PostgreSQL, but does not run schema migrations, seed users, configure monitoring/alerting or verify backups. Persist database and logo volumes. Restrict host access to secrets and uploaded files. Follow [backup/restore](BACKUP-AND-RESTORE.md), [security](SECURITY.md), and [maintenance](MAINTENANCE.md).

No deployment or restore procedure in this guide was executed for S0. PostgreSQL restore is unverified.
