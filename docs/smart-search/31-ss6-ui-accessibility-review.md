# SS6 UI and Accessibility Review

**Scope:** Source review and database-free tests only. No visual browser acceptance or physical scanner testing was available.

## Verified from source

- `frontend/src/components/GlobalSearch.tsx` retains the header entry point, ordinary search route, active-company scope, existing debounce, Viewer path, ordinary result navigation, and scanner Enter handling. Recognized Smart Search is restricted to Superadmin and submitted explicitly.
- Unknown colon-prefixed tokens such as `ABC:123` remain ordinary input. The command detector uses registered first-token keys. The UI command metadata is checked against the backend command registry in `frontend/tests/smart-search-ui.test.mjs`.
- Search/detail/group requests use cancellation or request sequence checks. Query changes reset pagination/results; detail requests use selected record IDs. Privileged state is cleared on identity/role changes and logout. No search persistence in localStorage/sessionStorage was found.
- CSS is separated in `GlobalSearch.css` and `SmartSearchDetail.css`, uses the existing light theme/tokens, responsive breakpoints, visible focus states and reduced-motion rules. Source-contract tests cover accessibility labels, keyboard behavior and responsive styling.
- `SmartSearchDetail.tsx` has a read-only detail view with unique record IDs; cross-company navigation does not change the active company. Existing detail information identifies current catalog names as current rather than historical item snapshots.
- Investigation groups have expansion controls and group-member pagination; result keys use unique record IDs. No first-match auto-selection is present.

## SS6-UI-001 — Resolved in SS6.1

Root cause: `GlobalSearch.tsx` required a Smart Search query to end in `:` before Enter would accept a suggestion. The guard now accepts any visible selected suggestion. Exact completed status/investigation/company values no longer suggest themselves, so the next Enter submits the command instead of looping. Tests cover `duplicate:b`, `missing:s`, `status:comp`, completed values, Tab, arrow keys, quoted clauses, IME handling, scanner ordinary input and explicit submission. **Owner approval:** SS6.1 implementation authorized. **SS7:** no longer blocked by this source defect; browser/physical scanner acceptance remains pending.

## Other narrow remediation

- 401/403 during Smart Search result/member pagination now clears privileged results, selected detail and expanded groups before showing the safe error.
- Exact barcode search and duplicate grouping use explicit `COLLATE "C"` comparisons so stored case variants and leading-zero variants remain distinct. This is a source contract decision; deployed PostgreSQL behavior still requires runtime verification.
- The backend limits combined investigation response members to 500. Effective member limit is returned in each group's pagination metadata.
- Application error middleware does not log request URL/query. A synthetic regression test verifies query terms are omitted from application logs. Reverse-proxy logs remain unverified.

## Source-level limitations / not visually verified

- Header/palette dimensions, contrast under actual rendered fonts, long values, nested-scroll behavior, mobile soft keyboard and full-screen detail appearance were not verified in a browser.
- No browser executable or Playwright/Puppeteer/DOM test package was installed. No dependency was installed. Normal frontend start was avoided because application providers can reach APIs.
- Physical scanner-generated keystrokes and Enter were not tested on hardware. Existing source distinguishes ordinary search and does not rely only on typing speed; scanner acceptance remains pending.
- Session 401/403 during load-more or group expansion presents an error and suppresses results but does not immediately clear all retained in-memory result data; clear it in approved remediation for defense in depth.

## Accessibility acceptance still required

Owner/runtime verification should cover keyboard-only operation, focus return, screen-reader announcements for async loading/results, combobox/dialog semantics, group expansion, page loading, IME composition, touch target size, contrast, reduced-motion and mobile scroll/focus behavior. Source-level markers are not a substitute for browser and assistive-technology testing.
