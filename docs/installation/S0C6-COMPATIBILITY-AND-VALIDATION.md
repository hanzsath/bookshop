# S0C.6 compatibility and validation

## Compatibility behavior

| Existing state | Expected behavior after S0C.6 source changes |
|---|---|
| Complete `business_info` | Configured values retain precedence for settings, report and catalogue document presentation. |
| Partial or absent `business_info` | Settings response remains the same shape but missing values are empty. Report/catalogue headings use `Bookshop Management`; optional contact lines stay empty. |
| Existing Other Invoice | Its stored business, customer, financial and structured bank snapshots remain the source for detail/PDF/Excel. No row is modified. |
| New Other Invoice without business name | Creation is rejected before invoice persistence; the UI explains that Settings configuration is required. |
| Existing company scope and permissions | Unchanged; no authorization, company membership or API route changes. |
| Other Invoice numbering and totals | Existing prefix, counter, calculation, rounding and submission contracts are unchanged. |
| Student sales invoice PDF with missing business settings | Existing renderer fallback remains unchanged because the invoice has no authoritative business-profile snapshot and production settings were not inspected. This remains an explicit compatibility and source-cleanup blocker. |

## Document handling

PDF and Excel builders continue to receive synthetic fixtures in tests. Configured values are passed through to visible headers; empty optional fields remain omitted or blank under the existing layout logic. Report dates, Asia/Colombo formatting, Sinhala font registration, currency formatting, totals, identifiers and report permissions are not changed. The Noto Sans Sinhala font and its third-party license notice are untouched.

The only filename change is the inventory report's unconfigured generic prefix. Configured business values do not become filenames. Workbook creator and PDF creator metadata now identify the application rather than a business.

## Validation evidence

Source-level, database-free validation completed:

- 191 focused backend tests passed across business-profile and document contracts, reports/exports, authorization/authentication, S0C.4/S0C.5 initialization contracts, and S0C.3 migration/schema checksums.
- 308 frontend tests passed, including the Other Invoice missing-business-name guard.
- Backend and frontend TypeScript no-emit checks passed.
- The sales-by-company mocked test passed with Node's existing `--experimental-test-module-mocks` flag; no database adapter was contacted.
- Local Markdown links in the seven modified documentation files resolved; `git diff --check` passed.
- Backend TypeScript emitted successfully to `/tmp/bookshop-s0c6-backend-build`.
- Vite compiled 157 frontend modules into `/tmp/bookshop-s0c6-frontend-build` in 5.52 seconds. The active `frontend/dist` was not touched.

No PostgreSQL execution, production configuration check, live API request or visual browser run is part of this milestone. Passing mocked document tests does not establish production output compatibility for an installation with incomplete settings.

## Remaining release conditions

1. An authorized owner must confirm required business configuration through the existing application before deploying these source changes to an existing installation.
2. The student sales invoice PDF fallback remains unresolved until output compatibility can be established with owner-provided evidence or a safe, separately approved transition decision.
3. Historical values in prior commits remain subject to the S0F history review; no history rewriting occurs here.
4. Fresh installation remains unsupported pending the bootstrap runner and isolated PostgreSQL verification.
