# SS0 — Proposed API design

**Status:** Design only; no endpoint exists for Smart Search.

## Findings

### SS0-API-01 — Existing `/api/search` contract must remain the ordinary search path
- **Severity:** High
- **Evidence:** `backend/src/modules/search/routes.ts:13-25` requires `q`, `companyId`, bounded limit/offset and `authorizeCompany('students:view')`; frontend sends it for all current input (`frontend/src/components/GlobalSearch.tsx:148-161`).
- **Impact:** Reusing it for global commands risks expanding normal-user access or breaking barcode/student lookup.
- **Recommendation:** Preserve its contract and add a separate Smart Search endpoint with exact Superadmin authorization.
- **Approval:** Implementation requires owner approval.

### SS0-API-02 — Detail route already owns record authorization
- **Severity:** Medium
- **Evidence:** Sale routes load and check company permission for individual records (`backend/src/modules/sales/routes.ts:825-850,866-908`).
- **Impact:** Search results cannot act as authorization tokens.
- **Recommendation:** Navigate to existing `/sales/:id`; do not change active company or bypass detail checks. If existing detail route denies cross-company Superadmin unexpectedly, document and obtain approval before modifying.
- **Approval:** Implementation requires owner approval.

## Endpoint proposal

`POST /api/search/smart` (recommend POST to avoid query text in URLs, browser history and proxy request-target logs)

Middleware: `authenticate` → `authorizeRole('superadmin')` → Zod body schema → parse command AST → bounded service/query → minimal projection. Ensure the role is resolved from current authenticated session, never request body/header.

Request:

```json
{
  "query": "company:siriyo amount:7154 status:completed",
  "scope": { "company": "active" },
  "cursor": null,
  "limit": 25
}
```

Proposed body rules: `query` max 500, `limit` 1–25, opaque cursor tied to normalized AST and scope, and no caller-provided arbitrary company IDs for `company:all`. Parse `company:` using server-side company records. Active company code/id may be included in the resolved scope but must be validated against server-known company data.

Response:

```json
{
  "scope": { "kind": "company", "companyId": "…", "companyCode": "SIR", "companyName": "Siriyo" },
  "filters": [{ "key": "amount", "display": "amount:7154" }],
  "counts": { "sales": 3, "students": 0 },
  "results": {
    "sales": [{
      "id": "…", "saleNumber": "INV-SIR-00125", "status": "completed",
      "subtotal": "7134.00", "packingCharge": "20.00", "grandTotal": "7154.00",
      "createdAt": "…", "completedAt": "…", "voidedAt": null,
      "voidReason": null,
      "student": { "id": "…", "fullName": "…", "studentNumber": "00125", "barcode": "00125" },
      "company": { "code": "SIR", "name": "Siriyo" },
      "creator": { "username": "…", "displayName": "…" },
      "voider": null
    }],
    "students": []
  },
  "page": { "nextCursor": null, "hasMore": false, "truncated": false }
}
```

Projection is illustrative and must be minimized/authorized. No password hashes, sessions, contacts/address, freeform notes, payment references, item costs, or raw audit details. Detail drawer obtains full sale from existing authorized detail route; audit history uses existing audit APIs and permissions rather than over-fetching.

## Errors and privacy

- `400`: invalid grammar/field/range (safe field-specific detail; do not echo raw sensitive query).
- `401`: absent/expired session.
- `403`: role not Superadmin or required access denied.
- `429`: rate limit.
- `5xx`: generic search failure with correlation ID only.
- Set/retain `Cache-Control: no-store`; no result/query persistence. Do not log full query or result body.
- Client uses `AbortController` and request generation IDs; cursor invalid when normalized query or scope changes.

## Query strategy

Use typed parser output and Prisma filters. Prefer separate bounded result categories with shared deterministic ordering and cursor/pagination. For duplicate/missing anti-joins, use a reviewed Prisma `groupBy`/relation filter where practical, else parameterized `$queryRaw` with fixed SQL. Never cast user barcode text to numeric. Exact Decimal fields use Prisma.Decimal or integer-cent range bounds.
