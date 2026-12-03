# SS1 — Parser architecture

## Scope and boundaries

The parser is pure TypeScript under `backend/src/modules/search/`. It imports no Prisma client, routes, authentication, browser APIs, storage, network client, or environment configuration. It returns typed filter data only; it creates no SQL and performs no company/seller resolution.

## Modules

- `smart-search-types.ts`: discriminated filter types, categories, mode, result/error and access context.
- `smart-search-limits.ts`: centralized limits and default scope/status/tolerance/timezone.
- `smart-search-command-registry.ts`: allowlisted descriptions/examples for command help/autocomplete.
- `smart-search-mode.ts`: pure role-aware mode detector.
- `smart-search-parser.ts`: bounded tokenizer, exact decimal parsing, command validation, compatibility checks, and typed output.
- `backend/tests/smart-search-parser.test.ts`: synthetic-data tests importing only parser utilities.

## Parser pipeline

1. Detect empty/ordinary/smart mode. An explicit recognized command prefix only becomes Smart Search when role is exactly `superadmin`.
2. Reject Smart Search input over 512 characters before tokenization.
3. Tokenize `key:value` clauses, respecting quoted values and supported escapes; record source positions for understandable errors.
4. Enforce 12-command maximum, duplicate-key policy, company value cap, and investigation compatibility.
5. Parse allowlisted values to typed filters. Monetary values normalize to strings and compare using `bigint` cents only inside parser validation. Identifier ranges compare digit strings by normalized magnitude-length and lexicographic digit order; no JS `Number` conversion occurs.
6. Return mode/category/filters/errors and static command metadata. Any error causes an `invalid-smart` result with no filters, preventing partial execution.

## Output/category policy

Filters are ordered as entered. Categories: `sales` for sale predicates, `students` for name/identifier predicates, `investigations` for investigation commands, `mixed` when student and sale criteria combine, with company scope excluded from category calculation. Investigation filters can combine only with company and name. The future service maps AST fields to fixed Prisma predicate builders or fixed parameterized SQL templates; it must never accept parser-produced SQL fragments because none are emitted.

## Authentication and future API seam

This SS1 work does not wire the parser into a route. Future service contract: authenticate current session, authorize exact `superadmin` role server-side, parse `query`, resolve company and seller names using authorized sources, map typed filters into bounded queries, and return explicit result projections. Ordinary `/api/search` remains separate and unchanged. Frontend role checks are presentation only. The default Smart Search scope is all companies while ordinary search remains active-company scoped.

## Decimal and date conventions

Money is represented in parser output as fixed two-place decimal strings. `bigint` cents are an internal validation technique, not serialized. `numeric(12,2)` maximum is `9999999999.99`. Dates remain validated civil-date strings. Future service must use `Asia/Colombo` explicitly to compute instant boundaries and query start inclusive/end exclusive.

## Security properties

- Fixed command/field/operator registry.
- Bounds checked before query planning.
- No dynamic SQL or query fragments.
- Unknown/invalid/repeated/incompatible clauses invalidate the whole request.
- Only role string is used by this pure mode detector; it is not authorization. Backend enforcement remains mandatory.
- Typed values may contain SQL-looking text (for example a quoted name); future DB access must parameterize it as data.
