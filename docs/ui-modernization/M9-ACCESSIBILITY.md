# M9B — Accessibility and keyboard navigation

**Status:** Source refinements complete; browser and assistive-technology acceptance pending.

## Source review and change

- New Sale quantity inputs have accessible item-specific names. Their prior utility class suppressed the native outline and supplied only a generic `focus` style. A page-scoped `:focus-visible` ring now uses the existing focus color, width, offset, and shadow tokens.
- Student search and barcode inputs, customer selection, quantity controls, and item selection markup were inspected. No input, shortcut, barcode, or selection handler was modified.
- The shared `Input` associates labels, hints, required markers, and validation text. The shared `Modal` exposes `role=dialog`, `aria-modal`, labelled title, optional description, close name, and a focus lifecycle. Existing status, alert, and table semantics were reviewed in target workflows.
- Global Search retains its existing label, shortcut, result focus style and keyboard implementation. Application route guards and the existing permission-controlled actions were left unchanged.
- M9 regression assertions cover the quantity focus contract, existing student/barcode inputs, role guards, sale void duplicate-submit guard, stock destructive confirmation guard, salary confirmation, and maintenance/reduced-motion contracts.

## Not claimed

Source inspection cannot prove WCAG 2.2 AA conformance. Contrast ratios, actual focus appearance, tab order, focus return in every dialog, keyboard-only barcode operation, screen-reader announcements, zoom/reflow, and Sinhala glyph rendering need browser/assistive-technology testing. Use the manual checklist in `M9-BROWSER-ACCEPTANCE-CHECKLIST.md` before M10.
