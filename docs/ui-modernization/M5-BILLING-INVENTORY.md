# M5A — New Sale and Billing Workflow Inventory

**Status:** Audit complete; implementation in progress.
**Evidence date:** 2026-12-02.

## New Sale access and company selection

- `App.tsx` wraps `/sales/new` in the existing `CompanyPermissionOnly permission="sales:create"` boundary. The company must also be active and include that permission to appear in the confirmation modal.
- The user confirms a company before the billing form renders. Confirmation is bound to the current user, active-company revision and still-eligible company list. Switching company warns before discarding an unfinished sale and is blocked during an active invoice operation.
- Student search requests include the active `companyId`; sale submission sends the selected `companyId`. Item catalogue requests use the established active-company API context and `studentBillingOnly=true`.

## Student selection and registration

- The Student details section offers Existing student and New student modes only when the active company grants `students:edit`. Users without that permission default to, and remain in, Existing student mode.
- Existing lookup accepts student number, barcode or name, waits 250ms after typing, requests up to 100 matches at a time, and exposes Load more. The clicked result is resolved by student ID, so reused barcodes do not select an arbitrary record.
- The selected-student card shows name, student number and barcode (or the existing missing-barcode label); Change student clears that selection.
- New registration requires both student number and barcode. Existing labels, native inputs, validation text, `aria-invalid`/`aria-describedby`, and values remain page-owned. After submit is attempted, missing fields get associated validation messages.
- New student registration mode defaults to New for eligible users and Existing for users without permission. Company changes initialize the permitted default; a same-company update preserves the user's chosen mode.
- Barcode input is native text input suitable for scanner keystrokes. There is no custom scanner protocol or page-specific keyboard shortcut. The focused field on entry is the existing student search or student number input.

## Catalogue, color and density

- Item search is debounced and paginated through the existing catalogue helper; duplicate item IDs are dropped when pages are appended. Request aborts and sequence IDs prevent stale search results from replacing current results.
- The current view preference is Grid or List; grid density remains selectable at 2, 4, 6 or 8 items per row. Preferences load from `/settings/preferences` and persist only after a user change.
- Each product card preserves its backend `colorCode` (with the existing default color when missing). Text contrast is selected by the existing luminance helper. Cards show SKU and Sinhala name, selected count/status and Add item wording. Catalogue cards intentionally do not show price or stock levels.
- Inactive or non-Student-Billing items are disabled. The selected-line validator flags a removed, inactive or billing-disabled item and prevents submission until resolved. The UI does not enforce stock quantity or display stock availability; existing API/server behavior remains authoritative, and no new stock restriction is implied.
- Loading skeletons, catalogue retry/error, empty catalogue/search, result count and Load more states already exist.

## Bill summary and financial behavior

- Adding a valid item increments its quantity; selected item snapshots preserve selected rows across catalogue paging/search. Quantity is adjustable via decrement/increment buttons or a number input; zero/empty removes the line. The Remove button has an item-specific accessible name.
- Adding an item scrolls the summary list only if the new row is outside its independently scrollable region. Quantity edits/removal do not force scrolling. The list is keyboard reachable and supports reduced motion.
- `calculateSubtotalCents`, `parseMoneyToCents` and `formatCents` use integer cents for line/subtotal display and guard unsafe/invalid values. Packing charge is editable only when enabled for the active company; it defaults to the current company setting and uses the existing non-negative, up-to-two-decimal validation and Rs 100,000 maximum. Disabled packing is sent as zero.
- Grand total remains the existing subtotal cents plus packing cents. No financial field, rounding rule, amount or calculation is changed by M5.
- Completion requires an active company, valid student selection/details, at least one valid item, safe prices/quantities and a valid enabled packing value. Existing disabled states include empty bill, busy, catalogue load/error and invalid selected items.
- Submission is a single existing `/sales/with-student` request with the current student mode, active company, selected item IDs/quantities and enabled packing amount. The busy state guards submit, disables the workspace and action, prevents company changes, and the success state resets for another sale. Duplicate student-number/API errors map to existing guidance. No new submission path is planned.
- Initial catalogue loading, search loading, student-search loading, retryable catalogue errors, inline validation, selected-item attention, submit failure, success and post-save catalogue-refresh warning states are present.

## Bill detail, permissions, print and PDF

- `BillPage` loads the existing `/sales/:id` detail and presents invoice number/date, student identifiers, company details, processor, saved line items, saved subtotal, packing charge and grand total. Sinhala item names and SKU are displayed when present; item order is preserved from the response.
- The table has a local horizontal scroller and 620px readable minimum. Summary values are the saved response fields, not recalculated client-side.
- Existing status presentation labels void sales. Edit Sale is shown only when `canEdit` and not void. Export PDF is hidden from Viewer; other existing roles use the current `/sales/:id/pdf` download request. Back-to-Sales links remain.
- Bill detail does not call `window.print`; a separate server PDF action exists. Existing `@media print` item-cell padding and shared global print rules are protected. M5 will only add screen-scoped Bill styling and will not change invoice numbering, PDF content or print rules.
- Bill detail has loading and load-error states; PDF export has disabled/progress state and success/error toast feedback.

## Existing relevant regression coverage

`sale-student-mode.test.mjs`, `billing-company-confirmation.test.mjs`, `bill-summary-scroll.test.mjs`, `sale-money.test.mjs`, `item-catalogue.test.mjs` and `sales-bill-presentation.test.mjs` cover student mode, company/permission confirmation, summary scrolling, calculations, catalogue behavior, price/stock presentation boundaries, saved detail values, PDF action and print split. M5 updates presentation-specific assertions only where existing visual motion is intentionally simplified; behavior contracts remain.
