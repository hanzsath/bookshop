# Light Design System Proposal

This is a preliminary M1 proposal. The existing token layer in `frontend/src/styles/tokens.css` already implements much of the requested direction; prefer tuning and adoption over replacement. Light theme only; do not add theme switching.

## Colors

Existing tokens include indigo primary `#4f46e5`, hover `#4338ca`, page background `#f8fafc`, white surface, slate borders/text, and paired semantic foreground/background tokens. Preserve semantic pairs, especially for readable small status text. Proposed palette values are starting points, not proof of WCAG contrast.

Contrast calculations were not run as a full UI audit. M1 must measure every actual foreground/background pair, focus ring, disabled state, badge and chart series against WCAG 2.2 AA targets. Do not use accent-only colors for text where a darker foreground token exists.

## Typography

`tailwind.config.js` defines Inter, Noto Sans Sinhala and JetBrains Mono families. `frontend/index.html` fetches Inter and Noto Sans Sinhala from Google Fonts; no bundled font path was confirmed in the inspected public/source tree. External font availability and CSP/network policy are runtime questions. Consider self-hosting only after licensing, file size, Sinhala glyph coverage, font-display, build and fallback review; avoid adding an unnecessary request.

Suggested hierarchy: page title 24px, section 18px, card/title 16px, body 14–16px, labels 13–14px, helper 12px; line height 1.45–1.6 for body. Existing tokens set a 14px body and separate title/section scales. Confirm Sinhala legibility and mixed-script line wrapping at actual screens.

## Layout and controls

Existing token scale includes 4/8/12/16/24/32/48 spacing, 40/44px control heights, radius 6/8/12/16px, and subtle/standard/overlay shadows. Keep a compact but touch-accessible control baseline; use 44px targets for primary touch actions, without inflating dense desktop data tables. Tabular numerals are appropriate for balances, invoice numbers and currency.

## Proposed component states

- Focus: visible 2px indigo ring with offset; never remove outline without replacement.
- Hover/active: modest surface/border shift, no large movement.
- Disabled: clear text and state, not opacity alone where contrast collapses.
- Status: icon or text label plus semantic token; color is supplementary.
- Tables: explicit row/column hierarchy, numeric alignment, accessible header associations, controlled density.
- Sinhala: Noto Sans Sinhala fallback, adequate line-height, avoid fixed-height clipping.

## No dark theme

Keep `color-scheme: light`; do not add system preference switching, dark tokens, or theme persistence. Reassess only through a separate owner-approved product decision.
