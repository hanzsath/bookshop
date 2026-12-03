# SS4 — Cross-company detail architecture

Status: source implementation complete; database, browser, and production verification remain pending.

## Architecture

Smart Search details are read through dedicated endpoints mounted below the existing Superadmin-only `/api/search/smart` router:

- `GET /api/search/smart/sales/:saleId`
- `GET /api/search/smart/students/:studentId`

The route reuses the SS2 `authenticate` and `authorizeRole('superadmin')` middleware. The role guard runs before detail request validation and before the detail service can reach its repository. The authoritative record selector is the validated UUID in the path. Barcode, student number, and client-supplied company IDs are never used as detail keys.

The detail service and Prisma repository are separate from Smart Search result search:

- `backend/src/modules/search/smart-search-detail-service.ts` validates role and page bounds, shapes allowlisted response objects, and emits exact decimal strings.
- `backend/src/modules/search/smart-search-detail-prisma-repository.ts` uses explicit `select` projections and bounded, stable page queries. Each read is enclosed in a PostgreSQL read-only transaction with a 5 second statement timeout and an 8 second transaction timeout.
- `backend/src/modules/search/smart-search-router.ts` validates path/query inputs and returns structured detail errors.
- `backend/src/modules/search/routes.ts` constructs and mounts the service/repository without changing the ordinary `/api/search` handler.

The existing sale and student detail routes were not reused: they return broader shapes and require company-scoped permissions. Existing audit routes also expose audit payloads and are not appropriate for this preview. No existing authorization was weakened.

## Selection and UI flow

`frontend/src/components/GlobalSearch.tsx` now opens the selected Smart Search sale or student by its record type and stable ID. It does not navigate away or change the active company. The search query, loaded Smart Search result array, and pagination state stay mounted behind the detail view. “Back to results” restores focus to the selected result. Ordinary search results retain their existing `/sales/:id` navigation.

`frontend/src/components/SmartSearchDetail.tsx` loads the detail API with an abort signal. A new selection, role change, or unmount aborts outstanding detail and pagination requests. A request sequence guard ignores late responses. A 401/403 while paging clears the loaded detail immediately. Detail data is held only in component state and is not stored in browser storage.

## Record projections

Sale preview includes sale identity/status, company, student identity/status, the original creator, stored financial amounts, lifecycle timestamps, voider/reason, bounded purchased items, and bounded safe activity. Notes are omitted because they are unrestricted free text. Student phone, email, address, and notes are excluded. Payments, authentication/session data, password hashes, item cost/market prices, and unrelated user fields are excluded.

`SaleItem.skuSnapshot`, `unitPrice`, and `lineTotal` are historical stored values. The schema has no historical item-name snapshot, so the preview labels `Item.nameEn` as the current catalog name and displays the stored SKU snapshot. It never substitutes current prices. The component makes no claim that a draft or void amount is completed revenue.

Student preview includes identity, company, active state, registration timestamp, and a bounded list of associated sale summaries. The repository constrains this query with the student UUID and the company ID loaded from that student record. A registered student with no sales is returned with an empty list. Same barcode/number values remain separate because selection and React keys use record IDs.

## Historical activity

Only existing `sale.created`, `sale.updated`, and `sale.voided` audit events are displayed. The query selects event ID/action/time and actor username/display name, never the `details` JSON. Descriptions are fixed application text. Completion is shown only from the stored `completedAt` lifecycle field; no completion audit entry is invented. Sale notes are not returned. If there are no recorded events, the UI says no recorded activity is available.

## Limitations

- Purchased item names are current catalog names, not historical names; SKU and price/line total are the historical values available in the schema.
- Existing audit logs do not establish that every historical sale has complete create/edit/void coverage. The preview displays only events actually recorded.
- There is no full record detail drawer route integration, print action, editing, voiding, or mutation control in this phase.
- Student-associated sales, sale items, and activity are individually paginated. Pages are capped at 100; page sizes are at most 100 (50 for activity). A user can load additional pages in the drawer.
- The palette remains the containing accessible dialog; the details view is not a nested dialog or focus trap.
- No schema or migration change is required.
