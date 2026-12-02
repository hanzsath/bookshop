# M8E — Alerts, Audit Logs and Exports

**Status:** Presentation changes complete; regression validation follows in M8I.

## Changes

- Alerts use page-scoped focus, table/numeric hierarchy and reduced-motion loading treatment.
- Audit filters, expandable event table and detail payloads have consistent focus, hierarchy and long-value wrapping.
- Existing Hand Over Items controls and preview use shared focus/control tokens; selected-item behavior and preview table structure remain.

## Preserved contracts

Alert generation/status/navigation and stock actions are unchanged. Audit event data, actor identifiers, action names, filters, pagination and records are unchanged; no audit write occurred. Export format, company-scoped item list, selection limit, preview fixture/data path, selected language, filenames, Excel content and permission checks are unchanged. No live export was generated.

## Changed files

- `frontend/src/pages/AlertsPage.tsx` (CSS import and presentation scope class only)
- `frontend/src/pages/AlertsPage.css` (new)
- `frontend/src/pages/AuditPage.tsx` (CSS import and presentation scope class only)
- `frontend/src/pages/AuditPage.css` (new)
- `frontend/src/styles/ExportsPage.css`

See [M8 validation](M8-VALIDATION.md) for existing and added regression checks.
