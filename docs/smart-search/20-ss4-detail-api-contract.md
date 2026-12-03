# SS4 — Detail API contract

Status: implemented at source level. No database or production API verification was performed.

## Endpoints

### Sale

`GET /api/search/smart/sales/:saleId?itemPage=1&itemLimit=25&activityPage=1&activityLimit=25`

- `saleId`: UUID, selected from the Smart Search result ID.
- Item page: 1–100, item limit: 1–100.
- Activity page: 1–100, activity limit: 1–50.
- Unknown query keys (including `companyId` or `role`) are rejected.

Returns `type`, `id`, `saleNumber`, `company`, `status`, `student`, `amounts`, `createdBy`, `createdAt`, `completedAt`, `voidedAt`, `voidedBy`, `voidReason`, `items`, and `activity`. Every amount is a decimal string with two fractional digits. Timestamps serialize as ISO 8601 UTC strings.

Each page has `{ records, page, limit, hasMore }`. Purchased-item records have a stable ID, SKU snapshot, quantity, stored unit price, stored line total, and optional current catalog item name. Activity records have a stable ID, allowlisted action, static description, time, and actor username/display name. Raw audit JSON is not returned.

### Student

`GET /api/search/smart/students/:studentId?page=1&limit=25`

- `studentId`: UUID, selected from the Smart Search result ID.
- Page: 1–100; limit: 1–100.
- Unknown query keys, including client-supplied `companyId`, are rejected.

Returns `type`, `id`, `student`, `company`, `isActive`, `registeredAt`, and `sales: { records, page, limit, hasMore }`. Each sale summary contains ID, sale number, status, exact decimal grand total, original creator username/display name, and creation timestamp.

## Authorization and errors

The existing session authenticator resolves `req.user` from the persisted session and current user role. `authorizeRole('superadmin')` runs before validation/service/repository access. Expected responses:

- `401` unauthenticated.
- `403` authenticated but not Superadmin.
- `400` malformed UUID, invalid page/limit, or unknown query parameter.
- `404` record no longer exists.
- `500` generic application error response from the existing error handler; internal details are not returned to the client.

Responses use `Cache-Control: private, no-store`; the application also sets API responses to `no-store` globally. No company context is accepted or changed. Company identity is selected from the record relationship.

## Read and write behavior

The detail Prisma repository exposes only read operations. Each detail query runs in a read-only transaction with a fixed 5 second statement timeout, bounded `take`, and stable ordering. There are no writes, audit insertions, persistent history, raw SQL fragments, or schema changes.

## Compatibility

Existing ordinary search and existing `/api/sales/:id` and `/api/students/:id` routes are unchanged. The Smart Search result contract remains unchanged; its existing sale/student IDs are used for detail selection.
