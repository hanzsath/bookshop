# Troubleshooting

| Symptom | Check |
|---|---|
| API exits during startup | Confirm `DATABASE_URL`, `SESSION_SECRET` (minimum 32 chars), `TURNSTILE_SECRET_KEY`, supported `NODE_ENV`, and that the configured port is available. Do not paste secret values into issue reports. |
| Browser cannot call API | Check exact `CORS_ORIGIN`, the browser origin, proxy `/api` routing, and that both processes are available. Do not open the backend publicly as a workaround. |
| Prisma cannot load its native engine | Use a supported Node/container platform and the OpenSSL runtime expected by the backend Containerfile. |
| Login is rejected | Check the instance's Turnstile site/secret pair and hostname, then use the instance's secure administrator recovery process. No default credential exists in this documentation. |
| Blank database does not start the app | This repository lacks a verified empty-schema bootstrap and first-admin process. Stop; do not stack historical SQL/migrations or run seed against production. Ask the owner/developer to resolve the documented bootstrap limitation. |
| `db:seed` reports that it is retired | This is intentional. The command exits before opening a database connection. Fresh installation and first-administrator creation remain unsupported; do not retry using old seed code. |
| Sinhala text is missing in a PDF | Check that deployed backend assets include the Noto Sans Sinhala font described under `backend/assets/fonts`; verify the target export in a safe test instance. |
| Build or test differs by Node version | Use Node 24, matching both Containerfiles, and the committed lockfile with `npm ci`. Do not upgrade dependencies as an ad-hoc fix. |

When reporting a problem, include app version, route/module, sanitized steps and redacted logs. Never attach a database dump or real student, employee, invoice or financial data to a public issue.
