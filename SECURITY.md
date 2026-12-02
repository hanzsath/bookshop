# Security policy

## Reporting a vulnerability

Do not post credentials, exploit details, personal information or production records in a public issue. Use the repository host's private vulnerability-reporting feature if it is enabled. If it is unavailable, contact the repository owner/maintainers through their verified repository profile and request a private reporting channel; do not guess an email address or send sensitive material to an unverified contact.

Include a concise impact description, affected release/path and safe reproduction details, omitting real customer data and secrets. Allow maintainers time to investigate and coordinate a fix before public disclosure.

## Supported versions and scope

No formal support window or security response SLA is currently defined. Report issues affecting the current reviewed source release. Security reports are not a substitute for application access support.

## Deployment reminders

Never publish environment files or production data. Keep API/database services behind a reviewed network boundary, use HTTPS and unique secrets, apply least privilege and verify backups. See [Administrator Security](docs/administration/SECURITY.md).
