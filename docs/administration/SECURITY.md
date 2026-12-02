# Security operations

- Store `DATABASE_URL`, `SESSION_SECRET`, `TURNSTILE_SECRET_KEY` and automation tokens in a secret manager or tightly permissioned environment file; never commit them.
- Generate unique secrets for each independent instance. Keep operational and valuation automation tokens distinct.
- Use HTTPS for all public access; keep PostgreSQL and API listeners private behind the proxy/network boundary.
- Protect administrator accounts, use least privilege and review company-specific grants before assigning them.
- Disable or restrict accounts promptly when access is no longer needed. Do not share sessions or credentials.
- Restrict logo storage, backups, logs and exports because they can contain sensitive data.
- Keep dependencies and host images on an owner-approved maintenance schedule; this repository does not auto-update them.
- Treat frontend-hidden controls as presentation only. The backend must enforce authorization.
- Never include student, employee, invoice, financial or secret data in public issue reports.

The source includes Argon2id password hashing, HttpOnly/SameSite cookies, secure cookies in production, CSRF origin protection, Helmet and permission/company checks. This source-level summary is not a security certification or guarantee that a deployment is configured correctly.
