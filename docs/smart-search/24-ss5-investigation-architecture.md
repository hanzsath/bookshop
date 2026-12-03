# SS5 — Investigation architecture

**Status:** Source implementation complete; database execution and runtime acceptance remain pending. SS5 does not change schema, migrations, indexes, or the ordinary search route.

## Request flow

`GET /api/search/smart` remains the only entry point. The existing nested router authenticates, applies the authoritative `authorizeRole('superadmin')` guard and `private, no-store` cache header before service execution. The service reuses `parseSmartSearch`, resolves company values through the existing exact-code → exact-name → partial resolver, and passes typed filters to `SmartSearchRepository.investigate`. The Prisma implementation runs fixed, parameterized read queries inside the existing read-only transaction with a five-second statement timeout. The response retains `category`, `records`, `pagination`, and `scope`; investigation categories use grouped records and the existing `hasMore` pagination model.

### Findings

#### SS5-ARCH-01 — Existing guarded route extended
- **Severity:** Informational
- **Evidence:** `backend/src/modules/search/smart-search-router.ts` validates bounded `groupId`, `memberPage`, and `memberLimit`; `backend/src/modules/search/smart-search-service.ts` independently checks the role, invokes the SS1 parser, resolves scope, and selects an investigation category.
- **Impact:** Existing SS2 authorization and command grammar remain the boundary; valid commands no longer return the deferred 501.
- **Recommendation:** Keep future investigation work behind this service/repository seam.
- **Approval:** SS5 source work was explicitly approved; database/runtime verification still needs separate approval.

#### SS5-ARCH-02 — Group and member pages are independently bounded
- **Severity:** Medium
- **Evidence:** `backend/src/modules/search/smart-search-prisma-repository.ts` uses an outer page of groups and per-group `LIMIT memberLimit + 1`; service limits group members to 50 and groups to 100. `GET /search/smart` re-runs the same parsed, company-resolved expression for a requested `groupId` and member page.
- **Impact:** Large duplicate groups are expandable without returning the full group or issuing one HTTP request per student.
- **Recommendation:** Keep `hasMore` explicit at both levels and never present loaded members as complete when it is true.
- **Approval:** No separate approval needed for source-level maintenance; schema/index changes need separate approval.

## Query semantics

- `duplicate:barcode` groups exact stored nonempty barcode strings over the resolved scope. It counts distinct student IDs and distinct companies, includes active and inactive students, preserves case and leading zeros, and filters null/whitespace-only values. Sales are not joined, so multiple sales cannot inflate student counts. Members include ID, barcode, student number, name, active status, and company code/name.
- `duplicate:student` groups completed sales by `(company_id, student_id)`, never student number or barcode. Only `status='completed'` contributes. Each group returns bounded sale IDs/numbers, decimal text grand totals, original creator username/display name, and creation timestamp.
- `missing:sale` selects active students with no company-correlated completed sale. Its page includes students with no sales or only draft/void sales. A bounded correlated count classifies no sales, draft only, voided only, draft and voided, or other noncompleted sale states where applicable.
- `missing:barcode` selects active students with null or whitespace-only barcode. Alphanumeric and numeric nonempty identifiers are retained as valid values. No sequence-gap detection exists.
- Investigations combine with the SS1-permitted `company:` and `name:` filters only. The parser rejects incompatible filters before repository execution.

Company resolution is unchanged: exact case-insensitive code, exact name, then partial code/name. Unknown scope returns an empty page with `resolved:false`; partially unresolved or ambiguous multi-company requests preserve SS2's 422 errors. Inactive companies remain included for historical investigations. No active company context is changed.

## Frontend integration

`frontend/src/lib/smart-search-ui.ts` adds a separately catalogued investigation suggestion group and `duplicate:`/`missing:` value suggestions. `frontend/src/components/GlobalSearch.tsx` renders compact expandable groups; each student or sale opens the existing `SmartSearchDetail` by unique ID. The query, group results, and expanded group state remain while detail is open. `frontend/src/components/GlobalSearch.css` contains the responsive light-theme group styles. Logout, user change, role change, a new expression, or closing the palette clears privileged investigation state. No history is persisted.

## Limitations

Queries compile through Prisma's parameterized SQL builder in tests but have not been executed against PostgreSQL. Query cost, collation, `[:space:]` behavior under production locale, actual schema/index state, and JSON projection behavior require approved non-production database verification. See `26-ss5-security-performance-review.md`.
