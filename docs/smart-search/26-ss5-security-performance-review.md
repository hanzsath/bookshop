# SS5 — Security and performance review

**Status:** Source review and mocked query-shape tests only. No database or production request was used.

## Security findings

### SS5-SEC-01 — Server-side Superadmin gate remains mandatory
- **Severity:** High
- **Evidence:** `backend/src/modules/search/smart-search-router.ts` applies the configured `authorizeSuperadmin` middleware before the route handler; `backend/src/modules/search/smart-search-service.ts` independently rejects any role other than `superadmin` before parsing/company/repository calls. Existing authentication sets the current user; request parameters cannot set role or company authorization.
- **Impact:** Non-Superadmin callers cannot execute investigation queries by manipulating palette input or query parameters.
- **Recommendation:** Keep direct-route denial tests and verify current role/session behavior only in an explicitly approved runtime environment.
- **Approval:** Runtime verification needs separate owner approval.

### SS5-SEC-02 — Query structure is fixed and user values are bound
- **Severity:** High
- **Evidence:** `backend/src/modules/search/smart-search-prisma-repository.ts` uses fixed `Prisma.sql` templates and bound company IDs, name text, barcode group values, and UUID member-group values. Table/column fragments are static source literals. Mock query tests assert SQL-looking values remain in bind values.
- **Impact:** Search input cannot inject SQL syntax; numeric casts are not used for barcode data.
- **Recommendation:** Preserve the fixed template and parameter binding pattern. Never accept client-generated SQL or predicates.
- **Approval:** No separate approval needed for source maintenance.

### SS5-SEC-03 — Scope and response are bounded and nonpersistent
- **Severity:** Medium
- **Evidence:** The route requires strict Zod query parameters, `groupId` max 200, member page max 1000, member limit max 50, group page limit max 100. The repository uses read-only transactions and a five-second statement timeout. Result selects omit email, password hashes, addresses, phone numbers, payments, raw audit payloads, and session data. No audit/search-history write was added. `Cache-Control: private, no-store` is set by the existing router.
- **Impact:** Data exposure and memory use are limited, though query scans can still be costly.
- **Recommendation:** Retain private/no-store caching and review proxy query-string logging/rate limits in approved deployment review; SS5 does not change infrastructure.
- **Approval:** Infrastructure inspection/change requires separate approval.

## Performance and correctness findings

### SS5-PERF-01 — Duplicate barcode grouping may scan broad student scope
- **Severity:** Medium
- **Evidence:** `Student.barcode` is nullable `varchar(100)` and has no schema-declared index; the old unique barcode index was dropped by migration `backend/prisma/migrations/20261119120000_allow_duplicate_student_barcodes/migration.sql`. The repository groups exact values in PostgreSQL, then fetches only a bounded page of group members.
- **Impact:** Global searches may scan many student rows. Company filters reduce work but are optional by SS1.
- **Recommendation:** Measure with an approved isolated database. Consider a partial index on nonblank barcode only after measured evidence, migration review, and explicit owner approval. No index was added.
- **Approval:** Any index/migration requires separate explicit approval.

### SS5-PERF-02 — Missing and multiple-sale checks use existing relationship indexes
- **Severity:** Medium
- **Evidence:** `backend/prisma/schema.prisma` declares Sale indexes on `(studentId, createdAt DESC)`, `(companyId, createdAt DESC)`, and `status`; it does not declare `(studentId, status)` or `(companyId, studentId, status)`. Missing sales uses a company/student-correlated `NOT EXISTS`; multiple completed sales groups server-side by company/student. No student/sale table is loaded for application-side grouping, and no per-result HTTP/Prisma N+1 is used.
- **Impact:** Broad all-company anti-joins and conditional status counts may be expensive depending on production volume and actual indexes.
- **Recommendation:** Benchmark in an approved isolated environment. A `(student_id, status)` or `(company_id, student_id, status)` index may help, but should be considered only after `EXPLAIN`/measurement and separate approval.
- **Approval:** Measurement environment and index changes require explicit approval.

### SS5-PERF-03 — Text matching and database behavior remain unmeasured
- **Severity:** Informational
- **Evidence:** Investigation uses exact PostgreSQL text equality for barcodes, `strpos(lower(full_name), lower(boundName))` for allowed name filters, and `^[[:space:]]*$` to classify whitespace-only barcodes. Tests inspect generated Prisma SQL objects only; they do not execute SQL.
- **Impact:** Production collation, POSIX whitespace behavior, planner strategy, timeout rate, and response latency are not established.
- **Recommendation:** Verify with synthetic data in a separately approved isolated PostgreSQL environment before claiming production performance.
- **Approval:** Database verification requires separate owner approval.

## Residual risk

No schema/index changes, data writes, application startup, service restart, production API/database request, or deployment occurred in SS5. Existing GET query-string access logs may capture the command text; source configuration does not establish proxy redaction. Avoid adding raw command logging and review existing infrastructure logging only in an approved phase.
