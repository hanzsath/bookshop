# SS6 Performance Review

**Method:** Source-level analysis only. No `EXPLAIN`, database benchmark, production query, or live schema inspection was performed. Risks below are hypotheses from query structure, not measured production failures.

## Query review

| Area | Source behavior | Source-level risk / verification |
|---|---|---|
| Exact barcode/student | Fixed text equality under `lower()` for Smart Search exact identifiers | Student has no declared barcode index; applying `lower()` may prevent a normal index from serving exact lookup. Student number uniqueness is per company, but all-company Smart Search cannot rely on that compound constraint alone. Verify plans. |
| Numeric identifier ranges | Fixed allowlisted columns; `ltrim`/length and C collation text comparison; no numeric casts | Avoids invalid cast and integer overflow, preserves leading-zero values in output. Expression scans may be expensive and magnitude semantics with leading zeros require runtime fixtures. |
| Amount/date/sale filters | Decimal predicates use stored fields; date uses creation time bounds; sorted by createdAt + ID | Sales schema declares company+createdAt, status, student+createdAt indexes, but combinations across global company scope/status/amount may still scan/sort. No count aggregation in ordinary results. |
| Name/company partial match | `strpos(lower(full_name), lower(value))`; Prisma `contains` on company code/name | Likely scan for substring matching; ordinary B-tree fullName/company code indexes may not support lower/substring predicates. Company resolution can perform exact code, exact name, then partial reads per input. |
| Duplicate barcode | CTE filters companies before exact grouping; groups/counts distinct student IDs; bounded group and member page | Broad all-company scan/group and sort likely expensive without barcode index. Does not join sales, avoiding sale fanout. |
| Multiple completed sales | Groups completed sales by company+student, then returns bounded associated sales | Sales status and student/company-related indexes exist individually, but no declared compound `(companyId, studentId, status)` or `(status, companyId, studentId)` index. Grouping can scan many completed sales. |
| Missing sale | Active students with company-correlated `NOT EXISTS` on completed sales | Likely requires efficient sale company/student/status lookup; no matching compound index declared. Source query avoids loading students into application memory. |
| Missing barcode | Active students with null/empty/whitespace POSIX regex predicate | Requires broad student scan; no barcode index declared and whitespace predicate is non-sargable. |
| Detail items/sales/activity | Stable sort and `limit+1` pagination; explicit selected fields | Avoids unbounded response/N+1. Audit history has entity type/id/action predicates and createdAt ordering; no declared `AuditLog.entityId` index. |
| Company resolution | Up to 10 values resolved concurrently; each can perform up to 3 sequential precedence lookups | Up to roughly 30 short company queries per request in an ambiguous/partial resolution path; concurrent reads can pressure pool under request bursts. |

## Bounds and timeouts

Search transactions are read-only and set a 5-second PostgreSQL `statement_timeout`; interactive transaction timeout is 8 seconds with 2-second max wait. Result page is 1–100 with page capped at 1000. Investigation member page is 1–50 with page capped at 1000; group pages are 1–100. SS6.1 additionally caps a response to 500 group members: effective member limit is `min(requestedMemberLimit, floor(500 / requestedGroupCount))`, with a group expansion treated as one group. Thus `limit=100&memberLimit=50` yields a member page size of 5; `limit=25&memberLimit=50` yields 20; one group expansion may still use 50. Offset pagination can still become increasingly expensive (up to 99,900 groups or 49,950 members) and shift under concurrent data changes. The SQL can fetch one lookahead member per group before the service trims the response.

## Source-declared indexes reviewed

From `backend/prisma/schema.prisma` and checked-in migrations:

- Student: company/student number uniqueness; company and full name indexes; no declared barcode index.
- Sale: company/creation time, student/creation time and status indexes; no declared compound index for the investigation grouping/existence predicates.
- SaleItem: unique `(saleId,itemId)` gives a saleId-leading index.
- Company code is unique; company name has no declared index.
- AuditLog has createdAt-oriented indexing but no declared `entityId` index, despite detail history filtering by entityType/entityId/action.

These are source declarations only. Production index state may differ.

## Recommendations

1. In an approved isolated environment, capture plans and timings for all-company duplicate barcodes, duplicate completed sales, missing sales, missing barcodes, numeric ranges, partial names, company resolution, and audit history.
2. Compare candidate indexes only after plans show a benefit. Candidates to evaluate (not create): student barcode; sale `(companyId, studentId, status)`; audit `(entityType, entityId, action, createdAt)`; potentially company-name search support if substring lookup is material.
3. Consider keyset pagination for deep, frequently used result sets and cap total group member rows per response.
4. Consider limiting company-resolution lookups or a single bounded resolver query if real pool metrics show pressure.
5. Review rate limiting/request concurrency in the deployed stack; no app-level limiter was found in the inspected source.

No index or schema change is authorized by SS6. No performance number in this document is measured.

## Stable performance findings

### SS6-PERF-001 — Broad investigation grouping and existence checks

- **Severity:** Medium; unmeasured source-level risk, not a confirmed production failure.
- **Affected paths:** `backend/src/modules/search/smart-search-prisma-repository.ts`, `backend/prisma/schema.prisma`.
- **Evidence:** Duplicate barcode groups all scoped nonempty student barcodes; duplicate student groups completed sales; missing sale uses a correlated `NOT EXISTS`; missing barcode applies a whitespace predicate. Declared indexes do not include barcode or the full sale company/student/status combinations.
- **Reproduction/impact:** Broad all-company investigations on a large data set may scan, group and sort many rows. No production query was run.
- **Recommendation:** Collect approved query plans/latencies and evaluate indexes only from measured evidence.
- **Owner approval:** Required for database inspection/index changes. **Blocks SS7:** Runtime plan verification condition; no source-only claim of failure.

### SS6-PERF-002 — Deep offset and aggregate group-member response

- **Severity:** Medium.
- **Affected paths:** `backend/src/modules/search/smart-search-router.ts`, `backend/src/modules/search/smart-search-service.ts`, `backend/src/modules/search/smart-search-prisma-repository.ts`.
- **Evidence:** Page maxima allow high offsets; up to 100 investigation groups can each include up to 50 members in one response.
- **Reproduction/impact:** Request maximum group and member page size for an investigation with many matching groups. This can create a large payload and offset work, though requests remain bounded.
- **Recommendation:** Consider an aggregate row/payload budget and keyset pagination where useful.
- **Owner approval:** Required to change response limits/contract. **Blocks SS7:** No by itself; owner disposition recommended.

### SS6-PERF-003 — Lookup fanout and substring matching

- **Severity:** Low to Medium; unmeasured.
- **Affected paths:** `backend/src/modules/search/smart-search-service.ts`, `backend/src/modules/search/smart-search-prisma-repository.ts`.
- **Evidence:** Each of up to 10 company values can traverse exact-code, exact-name and partial-match resolution. Partial company/full-name predicates use substring/lower operations.
- **Reproduction/impact:** Compound partial company commands can issue multiple bounded reads and text predicates may scan. Burst behavior and pool impact are unknown.
- **Recommendation:** Measure query count/pool metrics and plans; optimize only if evidence shows material cost.
- **Owner approval:** Required for behavior/index changes. **Blocks SS7:** No, pending runtime measurement.

### SS6-PERF-004 — Audit history lookup lacks declared entity index

- **Severity:** Medium; source index gap, runtime impact unmeasured.
- **Affected paths:** `backend/src/modules/search/smart-search-detail-prisma-repository.ts`, `backend/prisma/schema.prisma`.
- **Evidence:** Detail activity filters AuditLog by entity type, entity ID and action and sorts by timestamp; schema declares no entityId index.
- **Reproduction/impact:** Large audit table may require a scan for detail activity pages.
- **Recommendation:** Verify production index state and plan; evaluate a composite index only with measured evidence and separate schema-change approval.
- **Owner approval:** Required for DB inspection or migration. **Blocks SS7:** Runtime detail-query validation is pending, but no source-only failure is asserted.
