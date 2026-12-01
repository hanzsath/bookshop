# R2 — Security and Authorization

## Credential scopes

Configuration is optional and validated with a 32-character minimum:

- `AUTOMATION_API_TOKEN`: operational automation access.
- `AUTOMATION_VALUATION_API_TOKEN`: separate valuation/financial access; it must differ from the operational token.

Use generated random secret values in the deployment secret manager. The checked-in `.env.example` contains placeholders only. Never put tokens in URLs, workflow source exports, email content, test fixtures or logs. Rotation and actual production secret configuration are deployment-owner tasks, not part of this source change.

Operational routes accept the operational credential; an explicitly authorized financial credential may also retrieve operational reports. Valuation accepts only the financial credential. Digest accepts either; operational scope receives a deliberate projection of stock, distribution and additions only, while financial scope is passed into the single snapshot operation and can receive valuation. Query values do not affect scope. Authentication hashes supplied and configured tokens with SHA-256 and compares fixed-length hashes using `timingSafeEqual`.

Missing credentials fail closed (`503`); missing/invalid bearer credentials receive generic `401`. Valuation requests using only the operational credential are rejected. Cost fields are omitted from the operational item select as well as from response DTOs. Do not treat a response projection alone as authorization.

## HTTP and operational controls

- Report routes are GET-only and retain application Helmet, CORS, CSRF-origin and request-target middleware.
- API responses set `Cache-Control: no-store`.
- Database failures return a generic safe response; tokens, SQL, stack traces and financial internals are not returned or logged by these handlers.
- The legacy daily report retains its existing authentication and payload.
- New read-only automation GET paths retain read-only availability during application maintenance mode; no write route is exempted.

## Data protection and future delivery

Valuation is confidential management information. Future n8n integration must use separate credential scopes, route recipients by an explicit allowlist, and deliver valuation attachments only to the owner and specifically authorized management. Never combine recipient lists in a way that forwards a valuation attachment to an operational-only recipient. Use one authorized digest snapshot and project recipient-specific payloads from it.

Do not retain PDFs, report JSON, Authorization headers or attachment contents in n8n execution data longer than the approved operational need. Disable successful execution payload retention where supported and sanitize failure notifications. Future PDF/email work is outside R2.

## Performance / resource controls

The repository uses bounded transaction acquisition/execution and local query timeouts. It aggregates movement, student invoice, Other Billing and alert data rather than issuing per-item queries. Addition detail is capped at 20,000 events with explicit 413 failure. The 35-second interactive transaction ceiling and 30-second statement timeout require production performance verification. No new dependency, index, service or persistent snapshot store was added. Inspect real query plans only after owner-approved production verification.
