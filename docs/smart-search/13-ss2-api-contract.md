# SS2 — API contract

**Status:** Implemented at source level; actual database behavior remains unverified.

## Endpoint

`GET /api/search/smart?q=<command-expression>&page=<positive-integer>&limit=<positive-integer>`

Example: `/api/search/smart?q=company%3Asiriyo%20amount%3A7154&page=1&limit=25`

`q` is required, 1–512 characters. `page` defaults to 1 and is limited to 1–1000. `limit` defaults to 25 and is limited to 1–100. Unknown query parameters are rejected. The maximum offset is 99,900. The SS1 parser enforces at most 12 commands, 10 company values and each schema-aligned value limit. Ordinary input is not accepted by this endpoint; the normal search endpoint remains separate.

## Authentication and authorization

The existing session `authenticate` middleware is used, followed by exact `authorizeRole('superadmin')` before query validation or search execution. Unauthenticated requests receive 401; authenticated non-Superadmins receive 403. The current session user role is authoritative. A second service-level role guard protects direct service use. Client role/user parameters are neither accepted nor trusted. Unauthorized test cases verify the repository is not called.

## Supported filters and defaults

The endpoint reuses the SS1 grammar and semantics:

- Financial: `amount:` exact/range/default ±50/custom ±tolerance; `subtotal:` exact/range; `packing:` exact. Exact/ranges match stored sale fields; boundaries are inclusive.
- Student: exact/range `barcode:` and `student:`, partial case-insensitive `name:`. Exact values remain strings with leading zeroes intact; range operations include numeric identifiers only.
- Company: `company:all`, one or multiple code/name values. Default is all companies. Exact code wins over exact name, which wins over partial match. Ambiguity or mixed resolved/unresolved values return 422; all-unresolved values return an empty result without widening scope. Inactive companies are included.
- Sale: exact `bill:` and original creator `seller:`, `status:all|completed|draft|void`, `date:` day or inclusive date range.

Filters combine with AND; multiple company values are OR-resolved. Default sale status is all statuses. No active company context is changed. Plain barcode input belongs to ordinary search, not this endpoint.

`duplicate:barcode`, `duplicate:student`, `missing:sale`, and `missing:barcode` are parsed but return HTTP 501 with `SMART_SEARCH_FEATURE_UNAVAILABLE`; no investigation query executes in SS2.

## Category selection

Sale criteria (`amount`, `subtotal`, `packing`, `bill`, `seller`, `date`, `status`) produce sale records. Identifier/name-only commands produce student records, including students without sales. Company-only expressions produce sale records. When student filters combine with sale criteria, they constrain sales. This is the service policy; no mixed result array is returned in this phase.

## Successful response

```json
{
  "category": "sales",
  "records": [
    {
      "type": "sale",
      "id": "synthetic-sale-id",
      "saleNumber": "SL-00125",
      "company": { "id": "synthetic-company-id", "code": "SIRIYO", "name": "Siriyo" },
      "student": { "id": "synthetic-student-id", "barcode": "00125", "studentNumber": "00251", "fullName": "Example Student" },
      "amounts": { "subtotal": "7134.00", "packingCharge": "20.00", "grandTotal": "7154.00" },
      "status": "completed",
      "createdBy": { "username": "example-user", "displayName": "Example User" },
      "createdAt": "2026-12-03T04:00:00.000Z",
      "completedAt": "2026-12-03T04:05:00.000Z"
    }
  ],
  "pagination": { "page": 1, "limit": 25, "hasMore": false },
  "scope": { "kind": "companies", "companyCodes": ["SIRIYO"], "resolved": true }
}
```

Amounts are decimal strings, never JS floating point. Student records use `type:"student"` with stable student ID and company/student projection. `scope` is `{ "kind":"all" }` or a company scope; unresolved-only company filters return a company scope with `resolved:false`, empty records, and `hasMore:false`. `total` is omitted intentionally to avoid an extra potentially expensive count scan. Stable ordering and limit+1 fetch provide `hasMore`.

## Errors

Error shape: `{ "error": string, "code": string, "details"?: unknown }`.

- 400 `INVALID_REQUEST`: malformed/missing query parameter or invalid pagination.
- 400 `INVALID_SMART_SEARCH`: parser validation errors, including unknown/repeated/incompatible commands.
- 401: unauthenticated, following the shared auth middleware response.
- 403 `FORBIDDEN`: authenticated role is not Superadmin.
- 422 `AMBIGUOUS_COMPANY` or `UNKNOWN_COMPANY`: company values cannot be resolved deterministically.
- 501 `SMART_SEARCH_FEATURE_UNAVAILABLE`: recognized deferred investigation command.
- Unexpected errors pass to the existing global handler; raw DB messages are not returned by the route.

## Date and money contract

Dates are civil dates in `Asia/Colombo`. A single day is `[local midnight, next local midnight)`; a range includes its last day by ending at midnight after it. The repository compares the sale creation timestamp. The service computes instants without OS timezone assumptions. Sale timestamps are ISO serialized by JSON. Money uses exact decimal filtering and database text serialization. Payments and financial aggregates are outside the contract.

## Logging and caching

App source applies `Cache-Control: no-store` to `/api`. The reviewed Express source has no request-target logger; the committed `deployment/Caddyfile` has no access-log directive. The actual production proxy/access-log configuration has not been inspected at runtime. Since URL query terms may be captured by upstream infrastructure, owner should decide whether the endpoint should become POST before deployment or approve verified query redaction. No production config was changed.
