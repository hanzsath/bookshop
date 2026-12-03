# SS0 — Testing strategy

**Status:** Plan only. No tests were run. The available package scripts include frontend `node --experimental-strip-types --test tests/*.test.mjs` and backend `tsx --test tests/*.test.ts`; execution is deferred until an approved implementation and safe database-free test configuration is confirmed.

## Findings

### SS0-TEST-01 — Relevant existing test utilities and regression coverage exist
- **Severity:** Informational
- **Evidence:** `frontend/tests/global-search.test.mjs`, `frontend/tests/student-lookup.test.mjs`, `frontend/tests/api-cancellation.test.mjs`, `frontend/tests/responsive-accessibility.test.mjs`, `backend/tests/header-invoice-search.test.ts`, `backend/tests/authorize-role.test.ts`, `backend/tests/authenticate.test.ts`, `backend/tests/student-identity.test.ts`, `backend/tests/pagination.test.ts`, and `backend/tests/financial-response.test.ts` exist. Synthetic fixture patterns appear under `backend/tests/fixtures/`.
- **Impact:** Search tests currently include source-assertion style; no Smart Search parser/service fixtures exist.
- **Recommendation:** Extract pure parser/query planning and inject repository functions so unit tests can mock all data and never instantiate a DB client.
- **Approval:** Test additions require owner approval.

## Database-free test matrix

1. **Parser unit tests:** quoted names with spaces, escaped quotes/backslashes, whitespace, empty value, malformed quote, unknown command, unknown enum, duplicate field, too many clauses, token length, control characters, incompatible command combinations, invalid ranges, stable AST ordering.
2. **Decimal tests:** exact `7154`, exact `7154.00`, two decimals, reject `1.001`, negative/overflow rules, range inclusivity, reversed range, ±100-cent approximate tolerance boundaries, no JS float equality.
3. **Identifier tests:** leading-zero barcode/student strings preserved, exact distinction between `00125` and `125`, alphanumeric barcode accepted for exact query, numeric range constraints and lexical width rules.
4. **Query planning tests with mocked data:** duplicate barcodes within same company, across company, null/empty exclusion, duplicate students with >1 completed sale, missing completed sales vs no sales semantics, deterministic company scope, no N+1 lookups.
5. **Authorization tests:** `authorizeRole('superadmin')` accepts current Superadmin session only; admin/user/viewer receive 403; missing/expired session 401; caller-supplied role ignored; current regular `/search` remains authorized company scoped.
6. **Cross-company tests:** default active company, `company:all` only Smart Search and Superadmin, company aliases ambiguity requires choice, result opening does not mutate active company, detail route denies unauthorized IDs.
7. **Normal-user regression:** plain barcode/student number still sends existing endpoint with active company; no command feature exposed; existing exact/partial behavior retained per role; result navigation unchanged.
8. **Scanner interaction:** fast scanner key burst plus Enter, scanner with no suffix, input focus, debounce interruption, exact duplicate barcode yields selectable list and no auto-selection, command autocomplete does not intercept scanner barcode, Ctrl/Cmd+K does not steal focus from sale input if policy says ignore editable targets.
9. **Keyboard/accessibility:** open/close/focus restore, arrows/Home/End/Enter/Escape/Tab, live result count, proper combobox or dialog relationships, screen-reader errors, color contrast, 44px touch targets, no focus trap unless modal.
10. **UI states:** initial, autocomplete, loading, empty, malformed command, 403, 401/session expiry, network/5xx, rate limit, duplicates, pagination and no stale display on scope/user change.
11. **Cancellation/races:** abort old request; ignore late completion; cursor resets on query/scope changes; logout clears results.
12. **Responsive:** 320px, 375px, tablet/tabletop wrap, desktop; no clipping/overflow; popover collision with header/company selector/alerts/account menu.
13. **Pagination:** stable ordering, no duplicated/omitted rows between pages, max results cap, malformed/forged cursor rejected.
14. **No persistent side effects:** mock service confirms read-only paths; no writes to AuditLog, preferences, or any business tables.

Use synthetic identifiers and money only. Avoid `.env`, live APIs, production DB URLs, and integration tests that import the real Prisma client. Any DB-backed integration/performance tests need separate approval and a disposable isolated test DB.
