# SS0 — Proposed Smart Search command specification

**Status:** Proposed contract only. None of these commands currently exists.

## Findings

### SS0-CMD-01 — Command syntax and default semantics need a written contract
- **Severity:** High
- **Evidence:** Existing search accepts one plain identifier `q` and companyId (`backend/src/modules/search/routes.ts:13-18`); there is no command parser in `backend/src/modules/search` or frontend global search.
- **Impact:** Ambiguous repeated fields, dates, numeric ranges and `company:all` could yield unexpectedly broad or contradictory searches.
- **Recommendation:** Adopt the deterministic grammar below, subject to owner approval before SS1.
- **Approval:** Owner decisions required before implementation.

## Grammar (recommended)

```ebnf
query       = clause, { whitespace, clause } ;
clause      = key, ":", value ;
key         = "amount" | "subtotal" | "packing" | "barcode" | "student"
            | "name" | "company" | "bill" | "seller" | "date"
            | "status" | "duplicate" | "missing" ;
value       = quoted | range | approximate | bare ;
quoted      = '"', { escaped-char | non-quote }, '"' ;
range       = scalar, ("-" | ".."), scalar ;
approximate= "~", decimal ;
bare        = non-whitespace, { non-whitespace } ;
```

Recommended parser details:

1. Case-insensitive command keys/enum values; preserve case in identifiers but compare textual identifiers case-insensitively where the existing app does.
2. Quote only values containing spaces, e.g. `name:"Student Name"`, `seller:"User Name"`. Support `\"` and `\\`; reject unterminated quotes, controls, empty values and trailing escape.
3. Whitespace separates tokens only outside quotes. Trim leading/trailing whitespace; collapse repeated whitespace between tokens.
4. Recognized command prefix activates Smart Search only for Superadmin. Unknown `word:value` is a validation error, never a fallback to plain search. Plain text, including numeric barcode, routes through existing search.
5. Maximum 500 characters, 10 clauses, 1 clause per key. Duplicate key is an error with guidance to edit the existing filter; this avoids undocumented AND/OR.
6. Require at least one filter. Bare query is not part of Smart Search. No implicit wildcard.
7. Reject reversed ranges, non-finite/out-of-domain values, mixed formats, date-time values, unsupported escaping, and unrecognized status/kind.
8. Repeated `company` is an error. `company:all` conflicts with any other company clause by definition; only one company clause is allowed.
9. `duplicate:barcode` and `duplicate:student` are student investigations and cannot combine with sale-only predicates (`amount`, `subtotal`, `packing`, `bill`, `seller`, `date`, `status`). They may combine with `company` and `name`, and duplicate kind cannot repeat.
10. `missing:sale` returns students with zero sales in the effective company scope (not zero completed sales) in v1. A separate completed-sale variant needs owner decision; example says completed, so recommended definition is **zero completed sales** and exclude students with only drafts/voids. This conflict must be resolved before SS1.
11. Result default status: all known statuses (`draft`, `completed`, `void`); do not silently default completed. If the owner prefers completed-only default, make it explicit in UI and API.
12. Default company scope for Smart Search: active company, displayed as such. `company:all` is the only explicit global scope. `company:CODE` or partial company name resolves one or more active companies deterministically; code exact match wins; ambiguous partial names return choices and do not execute. Inactive companies excluded unless a separate explicit requirement is approved.
13. Approximate amount tolerance default: **±1.00 currency unit** (exactly 100 cents). This is a proposed default needing approval. Match inclusive `[value - 1.00, value + 1.00]` on grandTotal.
14. Date boundaries use Asia/Colombo calendar dates and half-open UTC timestamps `[local midnight start, midnight after end)`. Single date covers that local day. Range end is inclusive in UI then converted to exclusive next-day bound.

## Field semantics

| Clause | Meaning |
|---|---|
| `amount:x` | Exact grandTotal, two decimal places maximum; omitted decimals are `.00` |
| `amount:a-b` | Inclusive grandTotal range, same currency, `a <= b` |
| `amount:~x` | GrandTotal within approved ±1.00 tolerance |
| `subtotal:x` | Exact sale subtotal |
| `packing:x` | Exact packing charge |
| `barcode:x` | Exact text barcode; preserve leading zeroes; digits or alphanumeric |
| `student:x` | Exact student number; preserve leading zeroes |
| `name:"..."` | Case-insensitive contains on student full name; minimum 2 chars recommended |
| `company:CODE` | Exact company code (case-insensitive) |
| `company:alpha` | Company name/code contains; ambiguous matches require user choice |
| `company:all` | All active companies; Superadmin-only route |
| `bill:SL-00125` | Exact saleNumber, case-insensitive if compatible with existing collation |
| `seller:username` | Exact username; autocomplete shows authorized seller identity label, result filter uses user id |
| `date:YYYY-MM-DD` | Sale creation calendar day in Asia/Colombo |
| `date:start..end` | Inclusive calendar dates in Asia/Colombo |
| `status:completed\|draft\|void` | Exact allowlisted sale status |
| `duplicate:barcode` | Students grouped by same non-null, non-empty barcode within effective scope; include company key in grouping unless owner requests global duplicate definition |
| `duplicate:student` | Students with more than one completed sale in effective scope (define by student identity) |
| `missing:sale` | Students with no completed sale; recommended to resolve example’s wording conflict as zero completed sales |

## Range semantics and unresolved cases

- Amounts use decimal strings parsed into integer cents, max 2 fractional digits, max supported precision consistent with `Decimal(12,2)`; never binary float.
- Barcode and student ranges are recommended digits-only **lexical** bounds with equal width. This keeps leading-zero identifiers stable and avoids invalid casts. But `00125` lexical ordering is only meaningful for same-width numeric strings; reject alpha and mismatched widths. Numeric conversion is not recommended.
- `company:alpha` can match multiple companies: autocomplete should require exact choice; free-text execution must not silently broaden to several companies.
- Duplicate barcode scope: per company is recommended; cross-company duplicates should be a separately named investigation to make grouping intentional. User asked duplicates both same/across companies; owner must choose whether `duplicate:barcode` means same-company only or any globally repeated string.
- Missing sales conflicts between “without any sales” in command label and example’s “without completed sales”; owner decision required.
- Name min length, inactive student inclusion, sorting key, result category allocation, and whether date means `createdAt` (recommended) or `completedAt` must be approved.

## SS1 finalization note

The SS0 proposal above is historical. SS1 finalized the approved command behavior, including the changed approximate tolerance of ±50.00, default all-company scope, all-status default, numeric-magnitude identifier ranges, quoted exact hyphenated values, the investigation compatibility matrix, and missing-barcode investigation. See [09-ss1-command-contract.md](09-ss1-command-contract.md) for the authoritative contract and [10-ss1-parser-architecture.md](10-ss1-parser-architecture.md) for parser output and the future service seam. Implementation status is recorded in [11-ss1-verification.md](11-ss1-verification.md).
