# SS1 — Final command contract

> **SS6.1 clarification:** Exact barcode commands compare stored barcode strings case-sensitively and preserve leading zeros. No case normalization is applied. Source queries and duplicate barcode grouping use explicit PostgreSQL `COLLATE "C"`; actual deployed PostgreSQL behavior remains pending runtime verification. Numeric range comparisons continue to compare magnitude and return original stored identifiers.

**Status:** Implemented as a pure parser contract. This is not a backend search API. Existing ordinary search remains untouched.

## Grammar and mode

A Smart Search expression is one or more whitespace-separated `key:value` clauses. Keys are case-insensitive and allowlisted. Quoted values use double quotes; within quotes only `\\` and `\"` escapes are accepted. Whitespace separates clauses outside quotes. Plain text mixed into an expression is invalid. A command key may appear once. Maximum 12 clauses.

The pure mode detector returns `empty`, `ordinary`, `smart`, or `invalid-smart`. Only a recognized command prefix opts in, and only when `role === "superadmin"`. Plain input such as `00125`, `123456789`, `ABC-001`, or `ABC:001` remains ordinary input. A recognized command from another role is ordinary input and grants no Smart Search access; the future backend must independently apply `authorizeRole('superadmin')`.

**Colon ambiguity:** the current schema/validators permit colon in barcode text. Therefore an unknown first token such as `ABC:123` cannot safely be assumed to be a command. Detection treats it as ordinary input. Unknown command keys after an explicit recognized prefix (for example `amount:1 bogus:x`) are rejected. This is intentional and should be revisited only if owners choose a delimiter/escape or a separate explicit command entry mechanism.

## Filter semantics

All independent filters combine with AND. Multiple values in one `company:` clause resolve independently and combine with OR. `company:all` cannot be combined with any other company value; repeated `company:` clauses are rejected.

- **Financial:** values are nonnegative decimal strings with at most 10 significant integer digits and 2 fractional digits, bounded by `9999999999.99`. No exponent, NaN, Infinity, negative values, rounding, reversed ranges, or overflow. Parsed values normalize to fixed two-place decimal strings. Exact amount/subtotal/packing; inclusive amount/subtotal range. `amount:~x` uses exactly ±`50.00`; `amount:x±t` uses a custom nonnegative tolerance. Approximate endpoints must remain within the supported decimal domain.
- **Identifiers:** exact barcode/student values remain strings and preserve leading zeros. Barcode max 100; student number max 50. Quoted values always mean exact values, including hyphens. An unquoted hyphenated value is a numeric range only if both endpoints contain digits only; otherwise it is exact text. Numeric ranges compare mathematical magnitude, not lexical order. Future query results keep each stored identifier unchanged; values such as `00125` and `125` can both match a numeric range containing 125, but remain separate records and are never merged. Nonnumeric stored values are excluded from numeric range operations.
- **Name:** case-insensitive partial match, length 2–200.
- **Company:** future backend resolves values. Recommended deterministic precedence per value: exact code (case-insensitive) → exact name (case-insensitive) → partial code/name. If partial resolution yields multiple companies, return an ambiguity error and require an explicit choice; do not broaden silently. Up to 10 values. Default Smart Search scope is all companies; explicit `company:` narrows it. `company:all` means all.
- **Sale:** bill and seller are exact; seller identifies original `Sale.createdBy`. Status allowlist is `all`, `completed`, `draft`, `void`; default is all. Dates are real `YYYY-MM-DD` calendar dates in `Asia/Colombo`; ranges include both entered days. The parser emits calendar boundaries; future service must convert to IANA timezone instants and query `[start, next-day-after-end)` without using server local timezone.
- **Investigations:** `duplicate:barcode` means same nonempty textual barcode assigned to multiple student records, grouped by the student records, not sales. Without company filter, duplicates are detected across all companies (including same-company duplicates). With a company filter, duplicates are detected within selected companies; rows are not merged across companies. `duplicate:student` means more than one completed sale per `(companyId, studentId)` and must be described as “multiple completed sales,” not fraud/error. `missing:sale` means no completed sale; students with only drafts/voids qualify. `missing:barcode` means null, empty, or whitespace-only barcode. Missing-sale defaults to active students. Duplicate investigations include active and inactive student records unless a future explicit active filter is added; missing-barcode defaults to active students, with inactive inclusion deferred to an explicit future filter. No missing sequence/gap detection.

## Investigation compatibility matrix

| Filter | `duplicate:barcode` | `duplicate:student` | `missing:sale` | `missing:barcode` |
|---|---:|---:|---:|---:|
| `company:` | Allowed | Allowed | Allowed | Allowed |
| `name:` | Allowed | Allowed | Allowed | Allowed |
| `amount`, `subtotal`, `packing` | Reject | Reject | Reject | Reject |
| `barcode:` or `student:` selector | Reject | Reject | Reject | Reject |
| `bill:`, `seller:`, `date:`, `status:` | Reject | Reject | Reject | Reject |
| Another investigation command | Reject | Reject | Reject | Reject |

## Command catalog

`amount`, `subtotal`, `packing`, `barcode`, `student`, `name`, `company`, `bill`, `seller`, `date`, `status`, `duplicate`, and `missing` are represented in `smart-search-command-registry.ts` with descriptions and examples for future autocomplete/help.

## Error codes

`INPUT_TOO_LONG`, `TOO_MANY_COMMANDS`, `NO_COMMANDS`, `MIXED_PLAIN_TEXT`, `MISSING_COMMAND`, `MISSING_VALUE`, `INVALID_ESCAPE`, `MALFORMED_QUOTES`, `TRAILING_QUOTED_TEXT`, `UNKNOWN_COMMAND`, `REPEATED_COMMAND`, `INVALID_AMOUNT`, `REVERSED_RANGE`, `APPROXIMATION_OUT_OF_RANGE`, `INVALID_APPROXIMATION`, `VALUE_TOO_LONG`, `INVALID_IDENTIFIER`, `VALUE_TOO_SHORT`, `TOO_MANY_COMPANIES`, `INVALID_COMPANY_VALUE`, `COMPANY_ALL_CONFLICT`, `DUPLICATE_COMPANY_VALUE`, `INVALID_STATUS`, `INVALID_DATE`, `INVALID_INVESTIGATION`, `INCOMPATIBLE_FILTERS`, `INCOMPATIBLE_INVESTIGATIONS`.

## Input limits

Central constants live in `smart-search-limits.ts`: input 512 characters; 12 commands; 10 company values; barcode 100; student number 50; sale number 40; seller username 80; student name 200; decimal max 10 integer digits and 2 fractional digits. Limits match inspected schema/validators except overall command text and clause counts, which are new parser bounds.

## Representative typed outputs

`company:siriyo amount:7154` →

```json
{
  "mode": "smart",
  "category": "sales",
  "filters": [
    { "kind": "company", "operator": "codesOrPartial", "values": ["siriyo"] },
    { "kind": "amount", "operator": "exact", "value": "7154.00" }
  ],
  "errors": []
}
```

`barcode:00100-00200` → `{ "kind": "barcode", "operator": "numericRange", "min": "00100", "max": "00200" }`.

`date:2026-12-01..2026-12-03` → `{ "kind": "date", "operator": "range", "start": "2026-12-01", "endInclusive": "2026-12-03", "endExclusive": "2026-12-04" }`; conversion of these civil dates to Asia/Colombo UTC instants is future service work.

## Future autocomplete source

Command descriptions/examples are static metadata. Company/seller/status suggestions must come from a future authorized backend source; no names, IDs, or production company list are hardcoded. Company exact/partial resolution errors are service-level results not parser guesses.
