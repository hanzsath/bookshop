# Configuration reference

Names below were traced to `backend/src/config/env.ts`, application source and `deployment/compose.yaml`. Values shown are synthetic placeholders. The backend refuses to start if required parsed settings are missing/invalid.

| Name | Scope | Required | Behavior / safe example | Security |
|---|---|---:|---|---|
| `DATABASE_URL` | Backend / Prisma | Yes | `postgresql://bookshop:<URL_ENCODED_PASSWORD>@127.0.0.1:5432/bookshop?schema=public` | Use an isolated DB for first setup; encode reserved password characters. Never publish the real URL. |
| `SESSION_SECRET` | Backend | Yes | Generate a private random value of at least 32 characters. | Secret; do not reuse examples or commit it. |
| `TURNSTILE_SECRET_KEY` | Backend login verification | Yes | Secret supplied for the configured Turnstile site. | Secret; do not publish. Login verification fails when invalid/unavailable. |
| `BIND_HOST` | Backend | No | Defaults to `127.0.0.1`; Compose sets `0.0.0.0` inside its network. | Bind only as required by the network/proxy design. |
| `PORT` | Backend | No | Defaults to `4000`. | Coordinate with local proxy/container configuration. |
| `NODE_ENV` | Backend | No | `development` by default; allowed: `development`, `production`, `test`. | Production sets secure session cookie behavior. |
| `CORS_ORIGIN` | Backend | No | Defaults to `http://localhost:5173`; exact allowed browser origin. | Set to the intended origin; not a wildcard credentialed policy. |
| `AUTOMATION_API_TOKEN` | Backend integration | No | Optional; at least 32 characters when set. | Keep private; operational access only. |
| `AUTOMATION_VALUATION_API_TOKEN` | Backend integration | No | Optional; at least 32 characters, distinct from operational token. | Keep private; grants valuation report scope. |
| `VITE_TURNSTILE_SITE_KEY` | Frontend build | Optional in source; required by Compose build | Public site key injected at frontend build time. | Not a secret, but configure for your own host. It is embedded in built files. |
| `DB_PASSWORD` | Compose PostgreSQL | Compose requires it | Synthetic unique password substituted into disposable Compose DB. | Do not reuse; URL-encode when constructing `DATABASE_URL`. |
| `BUSINESS_LOGO_DIR` | Backend file storage | No | Logo route falls back to its source-defined default; Compose uses `/data/logo`. | Ensure only the backend can write the configured directory and preserve uploads on backup. |

Advanced permission switches `PERMISSION_MANAGEMENT_ENABLED` and `PERMISSION_EVALUATOR_ENABLED` are read directly from `process.env` in source and default to off when unset. They are rollout gates, not general user configuration; enabling them requires the relevant migrations, parity review and owner-approved validation. The checked-in example lists these switches, but `env.ts` does not validate them.

Business identity is configured in the authenticated Settings page (`business_info`): business name, tagline, address, phone and email. The logo and Other Invoice salesperson/bank configuration use their existing separate settings controls. No organization identity or bank details are supplied as a fresh-install default. Configure a business name before creating an Other Invoice; existing invoice snapshots remain unchanged. Review [the S0C.6 business profile contract](../installation/S0C6-BUSINESS-PROFILE-CONTRACT.md) before upgrading an existing installation. Student sales invoice branding still has a legacy fallback whose compatibility remains under review.

`SATH_ADMIN_PASSWORD` is not a supported configuration option. The legacy seed is retired and no administrator-creation command is currently available. Do not provide passwords to seed scripts or command-line arguments.

Timezone behavior is handled in application code (report/date UI includes Asia/Colombo behavior); no supported application `TZ` setting is defined by the backend environment schema. Do not infer that changing host timezone is a supported substitute.
