# M9C — Responsive layout refinement

**Status:** Source review complete; visual viewport acceptance pending.

The existing shell has a mobile drawer breakpoint at 639px, tablet/desktop header rules through 1023px, and additional 1440px shell sizing. Existing shell sizing uses dynamic viewport units with a `100vh` fallback. New Sale and login already include safe-area-aware mobile padding; operational tables use contained horizontal scrollers and responsive page styles. The established New Sale density choices remain unchanged.

The M9 source review found no source-confirmed missing action or justified layout change that could safely be made without rendered evidence. Fixed minimum table widths are used within local scrollers in existing pages; whether their affordance, scroll focus and important columns remain understandable at a given width is a browser question.

Review targets for mocked browser acceptance:

| Viewport | Source inspection focus | Rendered status |
|---|---|---|
| 1920 × 1080 | Shell max width, financial tables, broad page headers | Pending |
| 1366 × 768 | Header actions, dense operational tables, dialogs | Pending |
| 1024 × 768 | Tablet shell/header transition, filters and card grids | Pending |
| 768 × 1024 | Mobile navigation mode, table scrollers, stacked forms | Pending |
| 390 × 844 | Action wrapping, safe areas, mixed-script labels, summary reachability | Pending |

This is not a claim that any viewport was visually tested. See the M9 browser checklist for mocked-data and route coverage requirements.
