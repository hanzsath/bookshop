# M9E — CSS quality and maintainability

**Status:** Scoped review and low-risk refinements complete.

- Existing design tokens are reused for the New Sale quantity focus ring; page CSS remains separate from business logic.
- Removed keyframes and declarations only where their page-entry/data-reveal selectors were deliberately removed. No selector was deleted based on a simple unreferenced text search.
- The Calculator transition now names the four properties used for its interaction state instead of `transition-all`.
- Existing print rules and screen/print isolation were preserved. No invoice, report, PDF, or export presentation rules were rewritten.
- Existing `!important` declarations and hardcoded legacy colors remain where they participate in existing Tailwind precedence, semantic mappings, or print styling. A broad cleanup would be high-risk and is not justified by this refinement milestone.
- Source scan baseline: 91 `!important` occurrences and 444 hex-color occurrences in frontend CSS. The latter is a text-match count, not the number of unique colors or declarations; this audit did not establish that each occurrence is a defect.
- Responsive breakpoints and the Tailwind CSS 3 configuration were not changed.

The remaining color literals and legacy overrides are maintainability opportunities, not automatically defects. Further removal requires computed-style and print verification in a browser.
