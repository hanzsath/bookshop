# Accessibility Audit

Target for future work: WCAG 2.2 AA. This is a source review, not a conformance claim.

## Verified positive evidence

- `Modal.tsx` implements dialog semantics and focus lifecycle behavior; feature-specific dialogs should still be checked individually.
- `Layout.tsx`/`Sidebar.tsx` implement a mobile drawer with dialog semantics, focus containment/restoration, Escape handling, and body scroll management. `frontend/tests/responsive-accessibility.test.mjs` contains source-contract assertions for those behaviors.
- `Input.tsx` associates hints/errors through IDs and passes required/invalid semantics; `shared-controls.test.mjs` checks source contracts.
- Global styles include focus-visible, print and reduced-motion rules; some component CSS also has reduced-motion handling.
- `PageHeader.css` supports wrapping long content; responsive tests inspect shell dimensions and control bounds.
- Tests are source assertions, not assistive technology or browser automation.

## Risks to verify

- Source-level existence does not prove all controls have labels, icon accessible names, correct table semantics or live announcements.
- Reduced-motion support is not shown to cover all page-specific CSS.
- Color contrast has not been measured across all actual combinations; muted/disabled text, badges, charts and focus indicators need sampling.
- Sinhala/mixed-script typography, clipping, zoom/reflow and screen-reader pronunciation were not tested.
- Native dialogs/dropdowns and custom menus need keyboard review; touch target size varies by control.
- SVG charts need accessible names, data summaries and non-color-only distinctions.
- Error feedback should be announced and focus behavior reviewed, especially in billing.

## M1+ acceptance checks

Use keyboard-only navigation, screen reader spot checks, 200% zoom/reflow, 320px width, contrast measurements, reduced-motion emulation, and dialog/dropdown focus tests. Test representative New Sale, Sales, Stock, Reports and Salaries workflows. Preserve business permissions; frontend visibility is never security enforcement.

**Status:** PARTIALLY VERIFIED from source; browser and assistive-technology validation UNVERIFIED.
