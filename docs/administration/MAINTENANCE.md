# Maintenance operations

Use a documented change window and owner approval for actions that affect users or data. Monitor API/web process health, PostgreSQL capacity, disk space, proxy/TLS renewal, logs, backup freshness, backup restore results and automation delivery. Keep operational runbooks and emergency contacts in your organization's private system, not in this public repository.

The application has a maintenance status/setting and server-side maintenance middleware. Only authorized administrators should use existing maintenance controls. Verify expected read-only access and mutation blocking in a safe test instance before a planned window; do not rely on an untested assumption.

Do not run repository concurrency tests or SQL verification scripts against production. The maintenance PostgreSQL test tooling requires a purpose-built isolated target and explicit test confirmation; review its test instructions before any use. No database or host probe was executed for S0.
