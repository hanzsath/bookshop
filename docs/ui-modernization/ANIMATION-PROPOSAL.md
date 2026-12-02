# Motion and Micro-interaction Proposal

## Existing evidence

CSS transitions and animations exist across shared shell, pages and dialogs. `tokens.css` defines 120/160/200ms motion values. Reduced-motion handling exists in `styles/index.css`, `Sidebar.css`, `Header.css`, `RouteContent.css`, billing modal styles and several page styles, but coverage is not proven universal. No animation library is required by current source.

## Proposed restrained system

| Interaction | Target |
|---|---:|
| Button hover/press | 100–150ms |
| Dropdown | 150ms opacity/transform |
| Tabs/selection | 120–160ms |
| Sidebar | 180–200ms |
| Dialog | ~200ms opacity and small translate |
| Slide-over | 200–250ms transform |
| Page content | 150–200ms, only when useful |
| Chart entry | 300–500ms, optional and disabled for reduced motion |
| Toast | ~200ms entrance/exit |

Prefer CSS opacity and transform; avoid layout-triggering animations, delay before billing actions, continuous decoration, and bouncing. Preserve immediate feedback for barcode, quantity and submit workflows. For reduced motion, remove nonessential transitions/animations and retain state change clarity.

## Recommendation

Use the existing token values and CSS approach. Do not add Motion unless future interaction complexity cannot be maintained with CSS and a measured user benefit justifies payload and lifecycle complexity. M9 should inventory every motion source and test `prefers-reduced-motion` in browser emulation.
