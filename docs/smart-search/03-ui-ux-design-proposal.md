# SS0 — UI/UX design proposal

## Findings

### SS0-UI-01 — Existing header already has a light, token-based visual language
- **Severity:** Informational
- **Evidence:** Header uses white surface, subtle shadow and tokens (`frontend/src/components/Header.css:1-15`); global tokens define indigo `#4f46e5`, light surfaces, Inter/system typography, 44px controls, rounded shapes, and shadow/focus values (`frontend/src/styles/tokens.css:1-15,17-30,90-155`).
- **Impact:** A separate visual system would look inconsistent.
- **Recommendation:** Reuse tokens and current shared icon/focus styles. Add one dedicated search stylesheet, imported by GlobalSearch, rather than broad header styling changes.
- **Approval:** Implementation requires owner approval.

### SS0-UI-02 — Desktop and mobile already use different header presentation
- **Severity:** Medium
- **Evidence:** Desktop search slot shown from `sm` upward; mobile uses header icon and dropdown (`frontend/src/components/Header.tsx:423-440,615-621`). Search width and tablet breakpoints in `frontend/src/components/Header.css:9-15,163-187`.
- **Impact:** A palette must not render twice or anchor to the hidden input on mobile.
- **Recommendation:** Keep compact header input. Ctrl/Cmd+K opens one shared overlay panel anchored to the active/visible search; mobile search button opens that same panel. Use a portal/fixed layer or a measured anchor to avoid clipping under header/sidebar.
- **Approval:** Implementation requires owner approval.

### SS0-UI-03 — Popover accessibility and stacking require review
- **Severity:** Medium
- **Evidence:** Existing input uses combobox/listbox ARIA and active descendant (`GlobalSearch.tsx:365-377`), result options support arrow and Enter (`:239-268`), focus styling is tokenized, and reduced motion exists (`Header.css:189-196`). Popover is absolute with z-50 under header z-30 (`GlobalSearch.tsx:423-429`, `Header.tsx:216-221`).
- **Impact:** Dialog semantics, focus restoration, viewport collision, clipping, mobile width and interactions with the company/account popovers need browser verification.
- **Recommendation:** If overlay palette: use dialog semantics, labelled input, focus management, Escape close, no focus trap unless truly modal, and one active overlay policy. If anchored popover: implement collision-aware placement and test clipping. Honor `prefers-reduced-motion`.
- **Approval:** Implementation requires owner approval.

## Proposed interaction

- Compact 44px high header field; 360–620px desktop width as space allows, 12px radius, subtle border/shadow, search icon, placeholder “Search students or bills…”, shortcut hint. Maintain minimum 44px touch targets.
- Ordinary text remains existing identifier search for all roles. Superadmins see a subdued “Commands” hint; recognized command prefixes show autocomplete. No manual mode switch.
- Ctrl/Cmd+K focuses the visible global search and opens the palette; Enter submits valid command queries. Scanner plain values remain ordinary identifier search and do not wait for command autocomplete.
- Explicit scope chip displays “Current company: SIRIYO” or “All companies”. Only an explicit `company:all` changes scope. A selected `company:` token displays its normalized company label.
- Parse valid tokens into removable chips; invalid tokens remain visible with inline field error. Do not submit a malformed expression.
- Use compact row typography; result grouping by Sales / Students; show duplicate identity fields and company prominently. Never preselect/open first barcode duplicate.
- Mobile: full-width sheet/popover below header with internal scroll, sticky query row, at least 44px row actions, clear close/back button, no horizontal overflow. When keyboard is absent, show a clear Search action.

## Desktop wireframe

```text
┌ Header: [company selector] [ 🔎  Search students or bills…  Ctrl K ] [alerts] [account] ┐
                         ┌────────────────────────────────────────────────────────────┐
                         │ Search  [company:siriyo amount:7154              ] [Clear] │
                         │ Scope: SIRIYO (explicit company filter)                    │
                         │ Filters: [company:siriyo ×] [amount:7154 ×]                 │
                         │ Sales (3)                                                  │
                         │ INV-SIR-00125  Completed  SIRIYO · Student 00125 · 00125   │
                         │ Student Name                         Rs 7,154.00 · date   │
                         │ ↑↓ navigate  ↵ open  Esc close                1–25 of 3   │
                         └────────────────────────────────────────────────────────────┘
```

## Mobile wireframe

```text
┌ Header: [☰] [company]                         [search] [bell] [account] ┐
└────────────────────────────────────────────────────────────────────────┘
┌ Search palette (viewport width; scrolls below fixed query) ────────────┐
│ [Search command or barcode…                                ] [Close] │
│ Current scope: SIRIYO                                                  │
│ Suggestions / parsed filters                                           │
│ Sales (3)                                                              │
│ INV-SIR-00125 · Completed                                              │
│ SIRIYO · Student 00125 · barcode 00125                                 │
│ Student Name · Rs 7,154.00 · 03 Dec 2026                         [Open] │
│ …                                                                      │
│ [Previous]                                             [Next]          │
└────────────────────────────────────────────────────────────────────────┘
```

## State treatment

- Initial: role-specific placeholder, scope line, command examples, keyboard hints.
- Autocomplete: accessible listbox options from authorized company/seller/status source; no company/seller suggestion endpoint until implemented and Superadmin guarded.
- Loading: polite `role=status`, spinner only plus “Searching…”.
- Empty: “No matching records”; preserve filters for editing.
- Invalid: token-specific plain-language error and caret/location; no request.
- Network: retry action; permission denied: clear results and explain access expired.
- Duplicates: explicit “N students share this barcode” and separated company/student rows; no auto-navigation.
- Results: count, categories, deterministic ordering, 25/page; pagination buttons and keyboard support.

## SS1 contract update

Parser metadata is now defined in `backend/src/modules/search/smart-search-command-registry.ts`. The palette should use those static descriptions/examples, while company and seller suggestions must come from a future authorized backend source. The finalized default Smart Search scope is **all companies** and default status is **all statuses**; the future UI must make this global scope unmistakable and must not silently change the active company. Command mode activates only for recognized command prefixes when the current UI session is Superadmin; server authorization remains mandatory. Ordinary barcode/student input remains the existing flow.
