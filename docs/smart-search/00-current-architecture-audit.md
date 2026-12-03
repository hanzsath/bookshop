# SS0 — Current search architecture audit

**Status:** source-inspection audit; no application runtime, database, or API was accessed. References use repository-relative paths and line numbers as inspected on 2026-12-03. Claims about production configuration and data remain unverified.

## Findings

### SS0-ARCH-01 — Existing global search is invoice-oriented and company-scoped
- **Severity:** Informational
- **Evidence:** `frontend/src/components/Header.tsx:15,423-425,615-621` mounts `GlobalSearch` in the desktop header and mobile dropdown. `frontend/src/components/GlobalSearch.tsx:40-68` gets active company and user; `:148-161` sends `/search?q=...&limit=...&companyId=...`.
- **Impact:** Existing behavior gives Superadmins the same selected-company search as other non-viewer users. No command grammar or cross-company search currently exists.
- **Recommendation:** Keep the existing route/flow for normal identifier input. Add a distinct server-guarded Smart Search path for explicit commands.
- **Approval:** Implementation requires owner approval after SS0.

### SS0-ARCH-02 — Ctrl/Cmd+K focuses and selects the current input
- **Severity:** Low
- **Evidence:** `frontend/src/components/GlobalSearch.tsx:75-102` installs a window keydown listener; Ctrl/Cmd+K prevents default, focuses and selects input, then opens the popover. Escape closes and blurs only when focus is within the search wrapper.
- **Impact:** It is not currently a modal command palette and does not open a dialog or trap focus. On mobile the desktop component is hidden while a separate mobile search is revealed by the header button; Ctrl/Cmd+K targets the hidden desktop input on narrow viewports (runtime behavior not tested).
- **Recommendation:** Route shortcut to one visible search instance or a single shared palette layer; restore focus on close and avoid duplicate global listeners.
- **Approval:** Implementation requires owner approval.

### SS0-ARCH-03 — Search state, debounce, cancellation, and errors are local to GlobalSearch
- **Severity:** Informational
- **Evidence:** `frontend/src/components/GlobalSearch.tsx:46-63` holds query/results/open/highlight/loading/error/pagination state and request refs. `:122-185` debounces by 220 ms (or zero after immediate submit), aborts prior fetches, ignores stale response IDs, resets on company change, and shows failure as “Search unavailable”. `frontend/src/lib/api.ts:5-38,41-43` uses fetch with credentials and optional AbortSignal.
- **Impact:** Failures are intentionally collapsed into a generic network-style state; a 403 is not separately represented in UI.
- **Recommendation:** Preserve stale-response protection, add explicit permission-denied and validation states for Smart Search, and clear sensitive results on logout/identity changes.
- **Approval:** Implementation requires owner approval.

### SS0-ARCH-04 — Exact and partial matching differ by role
- **Severity:** Medium
- **Evidence:** `backend/src/modules/search/header-invoice-search.ts:5-22` builds company-scoped OR conditions on student number and barcode, case-insensitive exact by default and optional contains. `backend/src/modules/search/routes.ts:27-68` runs exact plus partial pages only for role `viewer`; `:71-99` uses exact matching for other roles. `backend/tests/header-invoice-search.test.ts:6-36` verifies the where clauses and leading-zero preservation.
- **Impact:** Normal staff cannot find a partial identifier through the global header. Viewer requests can return repeated sale records for matching students. `GlobalSearch` renders sales only and navigates to `/sales/:id` (`frontend/src/components/GlobalSearch.tsx:231-234,290-347`).
- **Recommendation:** Keep these distinctions for plain input unless owner explicitly changes them; Smart Search parsing should only activate on explicit recognized command prefixes.
- **Approval:** Any behavior expansion requires owner approval.

### SS0-ARCH-05 — Backend request lifecycle is authenticated, validated, authorized, queried, projected
- **Severity:** Informational
- **Evidence:** `backend/src/app.ts:14-18,38-58` applies API no-store, request-target limit, CSRF origin protection, authentication through mounted search router, and mounts `/api/search`. `backend/src/modules/search/routes.ts:10-25` requires authentication, validates `q` (1–100 chars), UUID companyId, limit (1–30), offset (0–5000), and calls `authorizeCompany('students:view', ...)`. The route builds Prisma `Sale` queries, selects student fields, then maps results. `backend/src/config/database.ts` owns the Prisma client.
- **Lifecycle:** input event updates React `q` → effect trims query and schedules 220ms → authenticated credentialed GET `/api/search` with active company ID → Zod validation → company permission check → Prisma exact identifier filter → compact result projection → JSON → stale-request check → dropdown update → arrows change highlighted row → Enter/click navigates to `/sales/:id` and clears search.
- **Impact:** Route currently has no Superadmin-only distinction; its company authorization accepts Superadmin under existing authorization behavior.
- **Recommendation:** Implement Smart Search behind `authenticate` then `authorizeRole('superadmin')`, strict schema and purpose-built projection. Retain the current route for ordinary input.
- **Approval:** Implementation requires owner approval.

### SS0-ARCH-06 — Existing global-search automated coverage is source and helper focused
- **Severity:** Informational
- **Evidence:** `frontend/tests/global-search.test.mjs:5-36` checks presentation, route navigation, result fields, debounce and company parameter by source assertions. `backend/tests/header-invoice-search.test.ts:6-66` tests query construction, pagination planner and route source assertions.
- **Impact:** The cited tests do not demonstrate browser-level scanner timing, assistive-technology behavior, or live authorization/database behavior.
- **Recommendation:** Add mocked parser/service/route tests and controlled UI interaction tests during approved implementation; keep production database out of automated suites.
- **Approval:** Test additions require owner approval.

## Barcode and UI observations

- Scanner input is ordinary keyboard input into `type="search"`; no scanner detection or input timing algorithm exists in this component. The 220ms debounce can allow a complete fast scan to coalesce into one request, while a scanner-suffixed Enter selects the current highlighted result if present (`GlobalSearch.tsx:148-179,239-268`). For Superadmin plain barcode behavior must remain the existing path.
- Multiple student records can share barcodes (migration evidence in `01-database-schema-review.md`). Existing search can therefore return multiple invoices and Arrow/Enter picks whichever sale row is highlighted; it does not first resolve a unique student. Proposed Smart Search must never auto-open an arbitrary duplicate.
- Search result suggestions currently intentionally omit student full name (`frontend/tests/global-search.test.mjs:16-28`) and show sale number, status, student number, barcode, displayed date and amount.
- Desktop slot width is max 620px/42vw with a 320px flex basis (`frontend/src/components/Header.css:9-15`). Tablet reflows search to a full row; small screens hide it in favor of a header search button/dropdown (`Header.css:163-187`, `Header.tsx:423-425,429-440,615-621`). Search popover uses absolute positioning and `z-50` in `GlobalSearch.tsx:423-429`; header is `z-30`, company selector and account dropdown are independently positioned. Potential clipping/stacking must be checked in browser during SS6.
- Light-only tokens, indigo accent, focus ring, spacing, shape, shadow, and reduced motion already exist in `frontend/src/styles/tokens.css:1-163`, `frontend/src/styles/index.css:50-62`, and `frontend/src/components/Header.css:1-7,189-196`.
