# M1 Design Tokens

Canonical implementation: `frontend/src/styles/tokens.css`. Tailwind 3 maps `brand`, font families, radii and shadows to these variables in `frontend/tailwind.config.js`. Compatibility aliases remain intentionally available.

| Area | Canonical tokens / values |
|---|---|
| Brand | primary `#4F46E5`, hover `#4338CA`, active `#3730A3`, soft `#EEF2FF`, border `#C7D2FE` |
| Surfaces | page `#F8FAFC`, surface `#FFFFFF`, subtle `#F8FAFC`, neutral/hover `#F1F5F9`, active `#E2E8F0` |
| Text | primary `#0F172A`, secondary `#475569`, muted `#64748B`, disabled `#94A3B8` |
| Success | accent `#059669`, foreground `#065F46`, background `#D1FAE5`, border `#A7F3D0` |
| Warning/danger/info | Existing semantic accent, foreground, background and border pairs retained |
| Typography | Inter/system sans; Noto Sans Sinhala/sans; JetBrains Mono/ui-monospace; 12–24px semantic scales; tabular numerals |
| Spacing | 4/8/12/16/24/32/48px plus control/card values |
| Controls | 44px standard/touch target, 40px compact; disabled opacity token 0.5 |
| Shape | 6px small, 8px control, 12px card, 16px dialog, pill |
| Elevation | subtle, standard, overlay, focus; Tailwind shadow aliases point to variables |
| Motion | 100ms fast, 150ms normal, 200ms standard, 300ms slow; standard/ease-out curves |
| Layers | named base/sticky/sidebar-tooltip/dialog/toast/maintenance layers preserving existing numeric order |

Legacy names such as `--color-primary`, `--color-background`, `--color-success-text`, `--shadow-card`, and `--shadow-popover` remain aliases to canonical values. This avoids mass selector edits. Do not define new duplicate palette hex values in Tailwind config.

The existing token test checks selected text pairs against 4.5:1. That is not a full contrast audit; disabled states, focus rings, all component combinations, charts and Sinhala rendering still need browser-level verification. No dark tokens or theme switch exist or should be introduced under this product direction.
