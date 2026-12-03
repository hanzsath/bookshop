# SS3 — UI/UX implementation

## Header trigger

The existing global search position is retained. The input now has a compact token-styled light surface, indigo focus ring, search icon, clear action, loading spinner and platform shortcut hint. Ordinary-user placeholder text remains specific to student number/barcode; only Superadmins see “Search records or commands...”. Existing Header dimensions, company selector, account controls and responsive breakpoints were not redesigned.

## Command palette states

### Initial Superadmin state

```text
┌──────────────────────────────────────────────────────────────┐
│ Search [ Search records or commands...       ⌘ K ] [Close]  │
├──────────────────────────────────────────────────────────────┤
│ Search                         Smart Search defaults to all companies │
│ Suggested commands                                             │
│ amount:      Grand total; exact/range/approx · amount:7154     │
│ barcode:     Exact barcode or numeric range · barcode:00125    │
│ company:     Code/name or all · company:ALPHA1                 │
│ … supported commands only                                     │
│                                                    Esc Close    │
└──────────────────────────────────────────────────────────────┘
```

Ordinary roles see no Smart Search catalog or global scope controls. Their palette guidance remains active-company student identifier search.

### Active command state

```text
┌──────────────────────────────────────────────────────────────┐
│ [ company:ALPHA1 amount:7100-7200 status:completed ]          │
│ Smart Search                     Superadmin · command search  │
│ Scope: Company filter: ALPHA1 (requested; awaiting resolution)│
│ [company: ALPHA1 ×] [amount: 7100-7200 ×] [status: completed ×]│
│ Suggestions / validation message                               │
│                                      [Search records  Enter]   │
└──────────────────────────────────────────────────────────────┘
```

The input remains the single visible search input. Filters are tokenized with quote awareness; removal rebuilds the expression from raw tokens. Malformed quotes, unknown/repeated keys and mixed input stop before a request. Semantic field validation remains server-authoritative. The UI never claims a company match before the API response.

### Results state

```text
┌──────────────────────────────────────────────────────────────┐
│ Smart Search                                  Companies: ALPHA1│
│ Scope: Companies: ALPHA1                                     │
│ [company: ALPHA1 ×] [amount: 7100-7200 ×]                     │
│ Sales · 2 loaded                                               │
│ SL-00125  Completed             Rs 7,154.00                   │
│ Student name · No 00251 · Barcode 00125                       │
│ Alpha One (ALPHA1) · seller · Dec 3, 2026                     │
│ SL-00124  Draft                  Rs 7,110.00                  │
│ …                                                             │
│ 2 loaded; more results are available. [Load more]             │
└──────────────────────────────────────────────────────────────┘
```

Student rows display identity/company only. Duplicate students with a barcode remain separate rows. Cross-company sales are summaries, not links. Same-active-company sales can open the existing authorized sale detail route.

### Mobile

```text
┌──────────────────────────────┐
│ Header / company / search    │
│ [Search records or commands…]│
└──────────────────────────────┘
┌──────────────────────────────┐
│ Smart Search         [Close] │
│ [company:ALPHA1 amount:…]    │
│ Scope: Company filter…       │
│ Chips wrap                    │
│ Scrollable result rows       │
│ [Load more]                  │
│ ↑ ↓ Navigate · Enter · Esc   │
└──────────────────────────────┘
```

The mobile panel is near full-width, bounded by the dynamic viewport, scrollable and uses touch-sized rows. Ctrl/Cmd+K opens the existing mobile search dropdown and focuses its input.

## Autocomplete and feedback

Supported command prefixes include amount, subtotal, packing, barcode, student, name, company, bill, seller, status and date. Company/status values are contextual suggestions; static examples are checked against the backend registry. Investigation commands are not offered. Explicit attempts receive the SS2 deferred-feature message. Ambiguous company errors recommend explicit codes; unknown companies do not fall back globally.

Loading, empty, invalid syntax, validation, network, 401, 403, 422, 501 and load-more states use concise messages. Result counts say “N loaded” and no total is fabricated. Completed, draft and void statuses use both labels and distinct semantic token colors.

## Verification boundary

The CSS and DOM structure were source-reviewed and relevant source/accessibility tests pass. No browser screenshot or rendered visual inspection was captured because running the app would invoke auth/company API fetches without an approved fixture server. Visual fit and screen-reader behavior require browser acceptance in a safe environment.
