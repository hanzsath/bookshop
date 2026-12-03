# SS5 — Investigation command and API contract

**Status:** Implemented at source level. This document supplements SS1/SS2 and preserves their command grammar and ordinary-search contract.

## Commands

| Command | Grouping and inclusion | Default student state | Result category |
|---|---|---|---|
| `duplicate:barcode` | Exact stored barcode; at least two distinct student IDs in the selected company scope; null and whitespace-only excluded. Active and inactive students included. | N/A | `duplicateBarcode` |
| `duplicate:student` | More than one completed sale grouped by company ID and student ID. Draft and voided sales are excluded from count and members. Active and inactive students included. | N/A | `multipleCompletedSales` |
| `missing:sale` | Student has no completed sale; draft/void-only students qualify. | Active students only | `missingSale` |
| `missing:barcode` | Barcode is null or consists only of whitespace. | Active students only | `missingBarcode` |

All commands may combine with `company:` and `name:` only, per the SS1 compatibility matrix. All independent predicates are ANDed; company values are resolved individually and ORed. `company:all` is global. Unknown filters never broaden scope. An absent company filter defaults to all companies. Historical/inactive companies are included by the existing resolver.

## Group response

The endpoint remains `GET /api/search/smart?q=<command>&page=1&limit=25`. Investigation responses use the existing envelope:

```json
{
  "category": "duplicateBarcode",
  "records": [{
    "id": "00125",
    "category": "duplicateBarcode",
    "title": "Duplicate barcode",
    "summary": { "barcode": "00125", "recordCount": 2, "companyCount": 2 },
    "members": [{ "id": "synthetic-student-id", "studentNumber": "00251", "fullName": "Example Student", "barcode": "00125", "isActive": true, "companyCode": "ALPHA1", "companyName": "Alpha" }],
    "memberPagination": { "page": 1, "limit": 10, "hasMore": true }
  }],
  "pagination": { "page": 1, "limit": 25, "hasMore": false },
  "scope": { "kind": "all" }
}
```

The example is synthetic. `records` contains investigation groups only for investigation categories; ordinary `sales` and `students` records retain their SS2 structure. No total count is promised. `hasMore` describes additional groups; each group's `memberPagination.hasMore` independently describes additional members/sales.

To expand members, request the same command with `groupId`, `memberPage`, and `memberLimit`; these parameters are strict, bounded, and do not supply scope or authorization:

`GET /api/search/smart?q=duplicate%3Abarcode&page=1&limit=25&groupId=00125&memberPage=2&memberLimit=10`

The endpoint re-parses the expression, re-resolves company filters, and returns the selected group with that bounded member page. Barcode group IDs are exact barcode values (max 100 characters); student-group IDs are `<company UUID>:<student UUID>`; missing-student group IDs are the student UUID. Group IDs are always bound values; UUID forms are validated before SQL casts.

### Category data

- `duplicateBarcode.summary`: `barcode`, `recordCount`, `companyCount`; members identify the separate students and companies.
- `multipleCompletedSales.summary`: `student` identity and company, `completedSaleCount`; members contain sale ID/number, stored grand total as decimal text, original creator username/display name, and creation timestamp.
- `missingSale.summary`: student identity, company, `saleState` when established (`noSales`, `draftOnly`, `voidedOnly`, `draftAndVoided`, or other noncompleted sales); no completed sale is guaranteed by the query.
- `missingBarcode.summary`: student identity and company; members show the same record and active/registration metadata. No numeric validity or sequence gap is inferred.

## Errors and bounds

Existing 401/403 authentication and role behavior is unchanged. Parser errors return 400 `INVALID_SMART_SEARCH`; unknown/ambiguous companies retain existing 422 `UNKNOWN_COMPANY`/`AMBIGUOUS_COMPANY`; invalid group/member pagination returns 400. Valid investigation commands no longer return 501. Requests and responses retain `private, no-store`.

Group pages use existing `page` (1–1000) and `limit` (1–100). Member pages use `memberPage` (1–1000) and `memberLimit` (1–50, default 10). Group and member sorting is deterministic with company code, identifier, and unique UUID secondary keys; completed sales sort newest first then unique sale UUID. No search totals or full-group payloads are returned.

**SS6.1 response bound:** The service limits serialized investigation group members to 500 per response. Effective member page size is `min(requested memberLimit, floor(500 / requested group limit))`; a single `groupId` expansion is treated as one group and retains the 1–50 member range. The effective value is returned in each group's `memberPagination.limit`, so subsequent expansion requests use the same bounded page size.

## UI contract

Only the existing Superadmin Smart Search palette advertises investigations. `duplicate:` offers `barcode` and `student`; `missing:` offers `sale` and `barcode`. Results are described as records for manual review, not confirmed fraud/error. Duplicate barcode students remain separate and open through SS4 by their student IDs. Completed sale members open by sale ID. Active company state is never changed. No mutation or bulk repair action is available.
