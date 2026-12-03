# SS2 — Backend architecture

**Status:** Source implementation complete. No database or application server was started for verification. This document supplements, and does not replace, the SS0/SS1 historical evidence.

## Request path

`GET /api/search/smart?q=...&page=1&limit=25` is mounted by `backend/src/modules/search/routes.ts`. The parent search router retains its existing `authenticate` middleware. The nested router at `backend/src/modules/search/smart-search-router.ts` applies that existing authentication function (which recognizes an already authenticated request), then `authorizeRole('superadmin')`, validates the query with strict Zod schema, and invokes `createSmartSearchService`. The role comes only from the authenticated `AuthRequest.user`; the service checks `superadmin` again. The service reuses `parseSmartSearch` and sends typed criteria to an injected `SmartSearchRepository`. `smart-search-prisma-repository.ts` resolves companies and performs bounded read-only queries. The ordinary `/api/search` handler remains in place and unchanged.

## Responsibilities

- `smart-search-router.ts`: authentication, Superadmin authorization, query validation, safe structured errors.
- `smart-search-service.ts`: parser reuse, independent role guard, deferred-feature response, company resolution, category selection, date conversion, pagination, scope metadata.
- `smart-search-date.ts`: convert Colombo civil midnight to UTC instants using `Intl` and the IANA zone, independent of host timezone.
- `smart-search-prisma-repository.ts`: fixed SQL structure with bound values, small projections, read-only transaction and timeout.
- Existing `smart-search-parser.ts`, registry, types and limits remain the only grammar implementation.

## Company and result behavior

Default scope and `company:all` mean all companies; no active-company value is read or changed. Each explicit company value resolves exact code (case insensitive), exact name, then case-insensitive partial code/name. More than one match at the winning precedence is a 422 ambiguity. If all supplied values are unknown, the service returns an empty page with `resolved:false`; it never widens scope. A mixed set containing a resolved and unknown value is a 422. IDs are deduplicated. Inactive companies are included so historical sales remain searchable.

Sale-specific filters (`amount`, `subtotal`, `packing`, `bill`, `seller`, `date`, `status`) select sale records. Identifier/name-only filters select student records, including students with no sales. Company-only searches return sales. Student predicates may constrain a sale search when combined with a sale predicate. Investigation commands are recognized by SS1 but return 501 in SS2 before company lookup or search execution.

## Query and projection design

The repository returns one row per sale or student using fixed joins and deterministic order: sales by creation timestamp descending then sale UUID descending; students by student number under `C` collation then UUID ascending. Sale creator joins `sales.created_by` and returns only username/display name. Monetary values are filtered as `Prisma.Decimal` values and selected as decimal text; no payment aggregation or total recalculation occurs. Returned projections omit payment data, items, password hashes, email, void metadata and audit history. Detail data belongs to separately authorized later routes/phases.

Each page fetches `limit + 1` rows to compute `hasMore` without a count scan. The response omits a total count. Query transactions are read-only and set a static 5-second PostgreSQL statement timeout; Prisma transaction max wait is 2 seconds and timeout 8 seconds. Company resolution uses bounded `findMany` SELECTs (`take: 2`) and includes inactive records.

## Numeric identifier ranges

Barcode and student-number storage is text. Numeric ranges use fixed SQL predicates: first require the stored value to match digits only, strip leading zeroes for comparison (all-zero becomes `0`), then compare normalized digit-string length and lexicographic order under `C` collation. No integer/decimal cast occurs, so long identifiers do not overflow and alphanumeric identifiers do not cause cast failures. The original stored value is returned; `00125` and `125` can both be separate range matches. Exact identifier matching remains case-insensitive as in the existing header identifier utility, but textual zero padding is preserved (exact `00125` does not match `125`).

## Boundaries and limitations

No schema, index, frontend, session or ordinary search implementation changes were made. Source-level performance expectations are unmeasured. Global amount, barcode-range, partial-name and cross-company searches may scan substantial data because the reviewed schema has no indexes on amount/barcode; per-query timeout bounds runtime but does not guarantee acceptable latency. Company resolution latency and query plans require an explicitly approved non-production database. No rate limiter was found in the inspected app source; deployment-level controls are unverified.

## Verification boundary

Tests inject mock repositories and use synthetic records. Backend app startup was not invoked: application middleware can read persistent maintenance/session state. The route is not mounted through `app.ts` during tests. No Prisma client connection, real query, production request, database write, migration or deployment occurred.
