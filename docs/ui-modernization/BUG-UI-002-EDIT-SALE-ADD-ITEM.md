# BUG-UI-002 — Edit Sale Add Item

## Report and root cause

The owner reported that Add item appeared not to work on Edit Sale: no item chooser or new row was apparent.

The click handler was already wired to a `type="button"` control and appended a line in React state. It selected `items[0]` automatically and did not scroll to or focus the appended row. The line was therefore easy to miss after a long invoice, while on a short invoice the default selection concealed the expected blank item-selection prompt. When the catalogue was empty or had failed to load, the handler still appended an unusable blank row without an explanation.

The same handler and markup are present in the pre-modernization implementation at `ec9109b`; the M0–M9 modernization commit changed only `SaleEditPage.css` for this page. This was a pre-existing usability defect, not a modernization regression.

## Implementation

- Add item now creates a blank row (`itemId: ''`) so the labelled Select item control is visible.
- After React renders the row, the page scrolls it into view and focuses its selector. The scroll uses browser `auto` behavior and respects the application reduced-motion rule.
- An unavailable or empty item catalogue produces an accessible status message instead of an unusable row.
- The row receives scroll margin so the sticky Save changes footer does not cover it.
- No API request occurs from the add-item action. Item changes remain local until the existing Save changes submission.

## Behavior preserved

Catalogue options still come from the existing authorized `/sales/:id/edit-items` response, whose backend route checks `sales:edit` for the sale's company. All returned active items remain selectable regardless of zero or negative stock; no new stock rule or company filter was added. Selecting an item still uses its existing catalogue selling price. Existing quantity and price controls, duplicate handling, removal, totals, validation, revision checks, save payload, audit behavior and stock reconciliation are unchanged. Existing sale lines are not modified by adding a blank line.

No database, production API, backend, financial record or permission behavior was accessed or changed.

## Files changed

- `frontend/src/pages/SaleEditPage.tsx`
- `frontend/src/pages/SaleEditPage.css`
- `frontend/tests/sale-edit-add-item.test.mjs`
- This documentation file.

## Validation

Validation completed with synthetic/source-contract tests only:

- Focused sale-edit suite: 3 test files passed, including the new Add item regression coverage.
- Full database-free frontend suite: 307 passed, 0 failed.
- TypeScript no-emit check: passed.
- Tailwind CSS compilation: passed.
- Isolated Vite build at `/tmp/bookshop-edit-sale-fix-build`: passed; 157 modules transformed in 4.91 seconds.
- `git diff --check`: passed.
- No database, production API, real student data, or production artifacts were accessed or changed.

Browser verification: unavailable in this environment; no browser executable or installed browser automation package was found. Rendered viewport, keyboard, and sticky-footer behavior therefore remain unverified in a browser. The new tests validate the implementation contract but do not substitute for visual testing.

## Deployment and rollback

Deployment is not authorized by this fix request. After separate owner approval, deploy through the normal reviewed frontend release procedure; do not copy this isolated build directly over production assets without the approved release workflow.

If rollback is approved, revert only the BUG-UI-002 commit after inspecting its file list, or restore only the listed page, stylesheet, regression test and documentation. Preserve all earlier commits, local evidence and deployment backups. No database or backend rollback is required.
