# M3 — Shared UI Components

**Status:** Implemented in source and locally validated; not deployed.
**Scope:** Existing shared controls and visual primitives; no whole-page migrations.

## Inventory and decisions

| Area | M3 decision |
|---|---|
| Button | Retain `Button` API; add backward-compatible `outline` visual variant. Existing primary, secondary, danger and ghost remain. `btn-icon` remains a CSS utility. Loading remains caller-owned using existing disabled/loading labels; no new submit behavior. |
| Inputs | Keep `Input` API and native controls. Existing `.form-input` styles cover text, search, number, date, select and textarea consumers; checkbox/radio remain native with accent token. No parsing or value changes. |
| Status badges | Keep `Badge` API; add an informational tone. Existing neutral/success/warning/danger/brand tones stay unchanged. No status mapping or business status definition changed. |
| Cards/stat cards | Keep `StatCard` props/tones and `.card` CSS foundation. Use existing token shadows and numeric styles. No page layout migration. |
| Tables/pagination | Retain `.table-base`, `.table-num`, `.pagination-*` classes and page-specific tables. No data behavior, sorting, pagination or exports changed. |
| Tabs/filter toolbars | No shared tab component exists. Defer page-specific controls to later page milestones rather than creating a parallel system in M3. |
| Dialogs | Keep `Modal` API, focus management, Escape, close protection and existing timing. Existing token-based surface and motion rules remain. |
| Dropdowns/tooltips | Keep feature-owned implementations; no generic dropdown/tooltip wrapper added. |
| Toasts | Keep provider API, roles, 4-second dismissal and timer cleanup. Use opt-in M1 entrance motion and a 44px dismiss target. |
| Loading/skeleton | Keep existing route/page loading structures; no generic spinner/skeleton was introduced because markup and semantics vary by workflow. |
| Empty/error states | Keep `EmptyState` and route error boundary. Page-specific validation/error content remains owned by each page. |
| Page headers | Keep `PageHeader` API and responsive behavior; broad adoption remains later scope. |

## Visual foundation

M3 uses M1 light semantic tokens and existing M2 shell styling. Button variants have consistent focus/disabled behavior; outline is a white surface with border and indigo hover feedback. Badge info uses the existing info foreground/background/border pair. Numeric negative styling remains explicit and danger-colored; M3 does not infer a number's business status. Toast shadow is restrained and its dismiss target is touch-sized.

`prefers-reduced-motion` continues to suppress motion utilities globally. Toast entrance uses the existing `motion-slide-in`; no delay was added to actions or form submission.

## Scope boundaries

No page files, business calculations, validation rules, routes, APIs, auth, permissions or company access were changed. The new outline and info variants are additive; no page was switched to them in M3. Page-by-page adoption can occur only in approved milestones.
