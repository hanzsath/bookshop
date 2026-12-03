# SS7.1 — Read-only PostgreSQL Runtime Verification

**Result:** Runtime SQL execution completed. **Do not deploy yet:** one medium correctness discrepancy needs owner review. This is database verification of the committed release source, not a production API test or deployment.

## Authorization and scope

The owner approved bounded, read-only verification against the existing production Bookshop database. The source revision inspected was `c536fb4f2866f1a535ef9e5d35193ceb0e225f44` on `main`. The release source was invoked directly through its Prisma service/repository code; no authenticated or unauthenticated production HTTP request was made.

No credentials, student names, student identifiers, sale numbers, or full records are included here. Search results were kept in process memory and reduced to aggregate assertions before reporting.

## Safety controls and deviations

- Confirmed database identity: database `bookshop`, PostgreSQL `16.14`, configured role `bookshop`, session timezone `UTC`.
- Database default collation and character classification are `en_US.utf8` / `en_US.utf8`. Student `barcode` and `student_number` are `varchar(100)` and `varchar(50)` and inherit the database collation (column collation metadata is null). Sales money columns are `numeric`; `created_at` is `timestamptz`.
- `transaction_read_only` was confirmed `on` before query work. Read transactions used `statement_timeout=5s`, `lock_timeout=1s`, and `idle_in_transaction_session_timeout=10s`. Application repository transactions were wrapped to add the two missing local limits, verify read-only state, and force rollback after each SELECT by aborting the Prisma callback. Direct metadata checks used `BEGIN TRANSACTION READ ONLY` and `ROLLBACK`.
- The configured `bookshop` role is **not a database read-only role**: catalog privilege checks showed database CREATE and table INSERT/UPDATE/DELETE privileges. No write statement was run. The read-only transaction setting was therefore essential.
- **Procedure deviation:** the first metadata probe used a Prisma read-only transaction that Prisma closed with its normal successful commit; it contained only catalog/statistics SELECTs and verified `transaction_read_only=on`. A later company-resolution instrumentation probe also committed SELECT-only reads; its search repository query was read-only with the five-second timeout, but its company lookup ran outside that repository transaction. Subsequent metadata, company-resolution, search, investigation, detail and aggregate checks used verified read-only transactions and rollback. No data or schema changes occurred.
- An initial psql harness formatting attempt exited before its intended SELECTs; the connection closed and rolled the transaction back. It did not issue a write.
- No production API requests, login, session operation, migration, seed, schema change, index change or service restart occurred.

## Environment, relationships, and indexes

Observed table statistics are approximate PostgreSQL planner statistics, not exact counts:

| Table | `n_live_tup` | Existing indexes relevant to Smart Search |
|---|---:|---|
| `students` | 2,768 | primary key; `idx_students_company`; `idx_students_name`; unique `(company_id,id)`; unique `(company_id,student_number)` |
| `sales` | 2,768 | primary key; `idx_sales_company_date`; `idx_sales_status`; `idx_sales_student_date`; unique sale number |
| `sale_items` | 26,834 | primary key; unique `(sale_id,item_id)` (usable by its `sale_id` prefix) |
| `companies` | 5 | primary key; unique company code |
| `audit_logs` | 3,346 | primary key; `idx_audit_logs_date` |

The actual foreign keys include students → companies, sales → the composite student/company pair and users, sale items → sales/items, and audit logs → users. There is no declared or actual index on `students.barcode`, no audit entity lookup index, and no company/student/status composite sale index. Company statistics had no recorded auto-analyze time; explain estimates for companies were much higher than `n_live_tup`, although a sequential scan is inexpensive for the five-row table. No `ANALYZE` or other statistics update was run.

## Runtime query checks

All checks below used the SS2–SS6.1 parser/service/repository implementation, synthetic search inputs unless a value was selected internally from one stored row, bounded page sizes, and aggregate-only output. PASS means the query executed and its safe invariants held; it does not imply every possible database record was exhaustively classified.

| Area | Result | Observed verification |
|---|---|---|
| Exact grand total, inclusive total range, default and custom approximation | **PASS** | Queries using one internally selected sale's stored values returned only rows satisfying exact cent comparisons; decimal values remained two-decimal strings. Synthetic exact/range/approximate forms also executed. |
| Exact subtotal and packing charge | **PASS** | Queries using stored values returned only exact stored values. No total was recalculated. |
| Barcode and student number exact values | **PASS** | Exact searches using internally selected stored values returned only exact barcode values and case-insensitive exact student-number values. Static leading-zero value `00125` had no stored match; this does not establish a positive production-data match for that literal. |
| Numeric identifier ranges | **PASS** | Barcode/student ranges returned values within numeric bounds; a range above JavaScript's safe integer boundary executed without casts or overflow. Original identifiers stayed strings. |
| Alphanumeric barcode query | **PASS / data-dependent** | The actual query ran with a synthetic alphanumeric value and returned no match. A real stored barcode exact query succeeded, but no alphanumeric stored value was emitted or confirmed as the selected sample. |
| Case and leading-zero comparison | **PASS** | Under explicit `COLLATE "C"`, synthetic `ABC`/`abc`, `ABC-001`/`abc-001`, and `00125`/`125` comparisons were all unequal. Actual column collation inherits `en_US.utf8`; explicit C collation was accepted by PostgreSQL 16.14. |
| Company exact, multiple, all, unknown | **PASS** | Real company codes were selected internally. Exact and two-company scopes resolved; all-company scope remained global. A synthetic unknown company returned zero records with `resolved:false`; it did not fall back to all companies. |
| Company scope before duplicate grouping | **PASS** | Global duplicate groups contained cross-company matches. Expanding one global group under a one-company scope returned no group and did not leak members; the scope still resolved. |
| Sale number, original seller, status | **PASS** | Sale number and seller searches using internally selected stored values matched those stored fields. Completed, draft, void and all-status query forms executed; returned rows matched the selected status. |
| Colombo date filters | **PASS** | A stored sale matched its Asia/Colombo creation date. Single-day parameters were `2026-12-02T18:30:00Z` through exclusive `2026-12-03T18:30:00Z`; inclusive Dec 1–3 used `2026-11-30T18:30:00Z` through exclusive `2026-12-03T18:30:00Z`. Source filters `created_at`, not completion/void timestamps. |
| `duplicate:barcode` | **PASS for returned groups** | The bounded page contained two groups, both cross-company; group counts were at least two, member IDs were distinct, and returned member barcodes matched their exact group values. A wider bounded page returned 41 groups and 82 serialized members. Other groups were not independently inspected member by member. |
| Duplicate group pagination/expansion | **PASS** | Consecutive group pages had distinct IDs. A real group expanded over member pages 1 and 2 returned one distinct member per page; page 1 indicated more members. Company-scoped expansion did not escape its resolved scope. |
| `duplicate:student` | **PASS / NOT APPLICABLE for positive case** | Query and plan executed, with no matching group in the checked result page. Runtime grouping of a positive multiple-completed-sale example could not be verified because none was returned. Source query groups by company/student and filters `status='completed'`. |
| `missing:sale` | **PASS for returned sample** | Active students were returned, including one real group expanded by unique student ID. Sale-state classifications were among the supported values. This was a bounded page, not an exhaustive independent count. |
| `missing:barcode` | **PASS for current aggregate state; Unicode edge finding below** | Query returned no active missing-barcode rows. Aggregate-only counts were zero for null, empty, PostgreSQL POSIX-whitespace-only, and the tested expanded whitespace set. |
| Combined investigation response bound | **PASS for current data** | `limit=100, memberLimit=50` resolved to member limit 5 and returned 41 groups / 82 members, below the 500-member cap. No group in the current response saturated the cap, so worst-case truncation was not exercised with production data. |
| Sale/student details | **PASS** | Existing detail service/repository returned a bounded five-item sale page, one safe activity event, exact decimal strings, and a bounded student sale summary. No detail values were printed. |

No database SQL error or five-second statement timeout occurred in the verification query runs. A parser rejection for `amount:~1.00` was expected: the default ±50.00 interval would be negative. The in-range `amount:~100.00` and a data-derived approximate query passed.

## Unicode whitespace finding

**SS7.1-COR-001 — Medium — FAIL for the broad Unicode-whitespace contract; no current affected rows found.**

`backend/src/modules/search/smart-search-prisma-repository.ts` uses `barcode ~ '^[[:space:]]*$'` to find missing barcodes and the inverse predicate to exclude blank duplicate barcodes. In the actual database, the synthetic PostgreSQL regex check returned true for ASCII space, tab, newline, NEL, em space, and ideographic space, but false for NBSP (U+00A0), narrow NBSP (U+202F), and BOM (U+FEFF). The student create/update validators use Zod `.trim()` in `backend/src/modules/students/routes.ts` and `backend/src/modules/sales/sale-student-schema.ts`; JavaScript trimming treats these tested characters as whitespace. Thus a legacy/imported barcode consisting only of one of the false-classified characters would be omitted from `missing:barcode` and would not be excluded from duplicate grouping. The aggregate query found zero rows consisting only of null, empty, POSIX whitespace, or the tested expanded whitespace characters at verification time.

**Impact:** Current matching data was not found, but imported/legacy values could be classified inconsistently. This is a correctness gap for the documented whitespace-only rule.

**Recommendation:** Owner approval is required before changing source. Define and test one explicit Unicode whitespace policy aligned with the application input policy, and use it consistently in missing and duplicate barcode predicates. No source change was made. This finding blocks deployment unless the owner explicitly accepts the narrower PostgreSQL POSIX whitespace semantics or approves a remediation phase.

## Query plans and timings

Plain `EXPLAIN (FORMAT JSON)` was run against SQL generated by the actual repository, with bound parameters retained. No `EXPLAIN ANALYZE`, benchmarks, concurrent queries, or load tests were run. The real source queries were then executed once per representative case and timed around the Prisma query call (database round-trip at this host; not HTTP or end-to-end latency).

| Query shape | Estimated plan cost / characteristics |
|---|---|
| Exact / range / approximate grand total, subtotal, packing | About 112–119; sequential scan of `sales`, small scan of `users`, nested joins, sort for stable order. No financial-field indexes. |
| Exact barcode | About 80; sequential scan of 2.8k students, company PK lookup, stable sort. No barcode index. |
| Numeric barcode/student range | About 276; sequential student scan and sort, company PK lookup. No unsafe cast; string-length and C-collation comparisons. |
| Exact student number | About 93; sequential scans/hash join because `lower(student_number)` is not served by the case-sensitive unique index. |
| Bill / seller | About 200–221; sequential scans and joins; lowercased predicates do not use the plain unique sale-number index. |
| Global duplicate barcode | About 553; sequential scan of students and companies, hash join, C-collation grouping and sorts. |
| Company-scoped duplicate barcode | About 112; company PK and `idx_students_company` bitmap scan, then bounded group/member sorts. |
| Multiple completed sales | About 530; sequential scans/hash joins over sales, students, companies and users, then aggregation. Current matching group page was empty. |
| Missing sale | About 247; anti-join scans students/sales; correlated sale-state lookup used `idx_sales_student_date`. |
| Missing barcode | About 80; sequential scan of students plus company PK lookup. Current result was empty. |
| Company exact and partial resolution | About 12.3 / 12.7; sequential scan and sort of the five-row company table. Insensitive lookup did not use unique `companies_code_key`, but this table is currently tiny. |

Observed individual Prisma query round-trips were generally about 2–29 ms; the 100-group/500-budget response query was about 82 ms. These are one-time local observations on the production database, not SLO measurements. Table sizes are small, so sequential scans are not classified as current production failures. Deep offsets, growth, concurrency and connection-pool impact remain unmeasured.

No declared indexes exist for barcode lookup, audit-log `(entity_type, entity_id, created_at)`, or a sale `(company_id, student_id, status)` access pattern. No index change is recommended solely from this small-sample plan review; collect representative workload data before proposing migrations.

## Privacy, authentication, and logging

- The local `deployment/Caddyfile` contains a `reverse_proxy` directive and no access-log directive. It is a repository Compose example, not confirmed production Caddy configuration.
- Application `backend/src/middleware/error-handler.ts` routes Smart Search failures through redacted logging and omits the raw query, message, stack and SQL message. `Cache-Control`/private no-store behavior is source-verified in the Smart Search route.
- Production Caddy/host/Cloudflare logs, retention, access policy, rate limiting and timeout configuration were not inspected. GET query strings may still be logged upstream. **NOT VERIFIED.**
- No API request was made. Runtime 401/403/Superadmin authorization, session expiration and live role changes are **NOT VERIFIED**. Source authentication reads the session; login/logout can write user/session/audit records, so authenticated checks remain separately gated.

## Outcome and deployment recommendation

- No production data or schema change occurred; no service or artifact was changed.
- All reported SQL results were bounded and read-only; the current `bookshop` database role nevertheless has write privileges, so continue to enforce `READ ONLY` transactions for verification.
- No timeouts, lock waiters or active SQL sessions were observed; aggregate session snapshots showed nine idle `Client` connections and zero lock waiters.
- **Deployment recommendation: BLOCK pending owner review of SS7.1-COR-001 and the documented transaction-procedure deviation.** The current data has no matching blank-barcode records, but the source semantics differ for some Unicode whitespace. No application source remediation, deployment, restart, backup replacement or production API test is authorized by SS7.1.
- The owner must separately review runtime authorization/logging limitations and explicitly approve deployment after deciding the whitespace finding.
