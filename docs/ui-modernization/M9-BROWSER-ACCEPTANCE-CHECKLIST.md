# M9 — Browser acceptance checklist (pending)

**Status:** Not executed. Browser-based visual acceptance remains pending for M10.

## Exact environment blocker

The workspace has no `chromium`, `chromium-browser`, `google-chrome`, or `firefox` executable on `PATH`, and no browser/desktop preview tool is exposed in the available tools. No browser was installed and no preview was deployed. The Vite configuration's development server proxies `/api` to `http://127.0.0.1:4000`; therefore do not start an ordinary dev preview against this checkout for M9 visual review. Use a disposable isolated test workspace and block/mock every API request first.

## Route and permission coverage matrix

Use synthetic accounts only. This matrix names the source guard to exercise; it is not a grant of access.

| Route(s) | Existing boundary to verify |
|---|---|
| `/login` | Existing public login UI; no real credentials or authentication service |
| `/maintenance` and maintenance boundary | Existing status/maintenance routing and access behavior; no state change |
| `/` | Authenticated `Protected`, Viewer path boundary |
| `/alerts`, `/companies`, `/students`, `/students/:id`, `/stock`, `/sales`, `/sales/:id`, `/sales/:id/edit` | Authenticated `Protected` and existing Viewer frontend path boundary |
| `/students/new` | Existing company-specific `students:edit` guard |
| `/sales/new` | Existing active-company `sales:create` guard and billing-company confirmation |
| `/items` | `items:edit` permission |
| `/other-invoices`, `/other-invoices/:id` | `other-invoices:view` permission |
| `/other-invoices/new`, `/other-invoices/:id/edit` | `other-invoices:create` permission |
| `/reports` | `reports:view` permission |
| `/reports/item-sales-summary`, `/permissions` | Existing `AdminOnly` guard |
| `/exports` | `exports:create` permission |
| `/employees`, `/salaries`, `/attendance` | `salaries:enter` permission |
| `/audit` | `audit:view` permission |
| `/settings` | `settings:edit`, with existing `other-invoices:settings` exception |
| `/users` | `users:manage` permission |

Also exercise synthetic roles: superadmin, admin, finance-capable role, standard user and viewer; test active/inactive companies and distinct company permission sets. Confirm denied routes/actions remain denied and do not infer server authorization from hidden controls.

## Mock fixture set

- Mixed English/Sinhala names, long names/identifiers, and empty/long text samples.
- Synthetic active and inactive companies, including company-scoped permission variants.
- Students with plain text numbers and barcode values; no real identifiers.
- Items with existing color examples, long bilingual names and varied stock states.
- Completed/void sale examples and test-only amounts; no sale submission.
- Synthetic salary statuses (unpaid, paid, cancelled, not saved); no payment action.
- Alerts at each existing severity, audit rows with long actor/event values, and export choices without generating a real export.
- Structured bank settings using fake values only; do not save.

## Viewports and checks

- [ ] 1920 × 1080: shell, tables, financial hierarchy, report print preview.
- [ ] 1366 × 768: page actions, toolbar wrap, dialogs and sticky regions.
- [ ] 1024 × 768: shell breakpoint, filters, cards and table scroll.
- [ ] 768 × 1024: navigation drawer, forms, dialogs and table focus.
- [ ] 390 × 844: safe areas, long Sinhala/English labels, summary/action access and no accidental page-wide overflow.
- [ ] Keyboard-only pass: logical tab order, visible focus, Escape/close behavior, Global Search shortcut, barcode/student flow, quantity controls, confirmation guards.
- [ ] Reduced motion: route changes, charts/totals, dialogs, loading, login, and maintenance illustration/countdown.
- [ ] Permission matrix: allowed and denied routes/actions for the synthetic roles above.
- [ ] Print: existing invoice and report output is unchanged.
- [ ] Network panel: only fixture endpoints; explicitly deny external and production hosts.

## Isolated test instructions

1. Prepare a disposable checkout/workspace using the already-installed project dependencies; do not change lockfiles or install anything.
2. Before rendering, configure the test browser to deny all external network traffic and route every `/api/*` request to an in-memory/static fixture responder. Never forward a request to the application's configured proxy or a production host.
3. Use a mock-only auth/session provider and synthetic role/company records. Do not enter real credentials, save settings, create users, submit sales, adjust stock, change salary state, or generate exports.
4. Bind any local preview to loopback only. Confirm the network deny rules before navigating to the route matrix.
5. Capture viewport screenshots and keyboard/reduced-motion/print observations. Record browser/version, fixture revision, routes/roles and failures with the M10 acceptance record.

Do not treat this checklist as completed until browser evidence is recorded.
