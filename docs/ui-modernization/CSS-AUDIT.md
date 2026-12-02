# CSS and Styling Audit

## Verified baseline

- Tailwind CSS 3 directives and shared `@apply` component styles are in `frontend/src/styles/index.css`.
- Tokens are centralized in `frontend/src/styles/tokens.css`; `main.tsx` imports token and global CSS.
- Page styles exist both beside pages (`pages/*.css`) and under `styles/`.
- The inspected source has 27 CSS files and approximately 8,935 CSS lines. `ReportsPage.css` is 2,215 lines; `SalariesPage.css` 1,253; `index.css` 964. Counts are simple source inventory, not generated bundle size.
- A scan found 84 `!important` occurrences across CSS and many hard-coded colors. Some are intentional print/reduced-motion overrides; each must be reviewed in context rather than mechanically removed.
- Responsive rules and reduced-motion rules exist in shared and many page/component styles, but coverage is uneven. Global print rules are in `styles/index.css`.

## Main issues

1. **Multiple styling systems.** Tailwind utilities, semantic CSS classes, CSS variables, component CSS and page CSS overlap. This increases the chance that visual fixes diverge.
2. **File placement inconsistency.** Page CSS has two homes, making ownership and cascade investigation harder.
3. **Token adoption is partial.** `tokens.css` has useful semantic variables, but local styles also hardcode colors and dimensions.
4. **Specificity and `!important`.** 84 matches were found. Some enforce print/accessibility behavior; local overrides in Attendance, Salaries and other dense styles should be rationalized only with visual/regression coverage.
5. **Large stylesheets.** Reports and Salaries are high-risk migration targets. Split by functional section only when editing those pages, not as a prerequisite sweeping refactor.
6. **Print styles are business functionality.** Invoice/report print and exports must be checked separately from screen styles.

## Incremental Tailwind approach

Tailwind is already active. Retain v3 and existing configuration for M1. Build on `tokens.css`; map a small set of semantic tokens into Tailwind theme extensions only if current configuration lacks them. New UI can use utilities plus the tokens; migrate one component/page at a time. Avoid a simultaneous v4 upgrade, CSS reset change, global typography rewrite, mass class conversion, or file relocation.

Suggested structure aligned with current tree:

```text
frontend/src/
  components/ui/        # existing reusable primitives
  components/           # shell and feature-shared UI
  pages/                # route-level screens
  lib/                  # API, auth, company, permissions, pure helpers
  styles/tokens.css     # existing design tokens
  styles/index.css      # global/base/shared/print rules, staged cleanup
  styles/               # existing page styles; avoid creating another home
```

Optional `styles/animations.css` or `styles/print.css` should be introduced only when extraction is part of an approved scoped migration and imports remain ordered. Do not create redundant directories solely to match a target diagram.

## Required checks per migrated page

Compare desktop and mobile layouts; keyboard/focus; long text and Sinhala; loading, empty and error states; reduced motion; table overflow; print output; class specificity; and before/after screenshots. No visual browser review was performed for M0.
