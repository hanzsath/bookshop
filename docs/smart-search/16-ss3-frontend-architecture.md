# SS3 — Frontend architecture

**Status:** Source implementation complete. Browser/runtime verification remains pending. SS0–SS2 documents remain historical evidence and are not rewritten.

## Search entry point and component

The existing `frontend/src/components/Header.tsx` continues to mount `GlobalSearch` in its existing desktop slot and its existing responsive mobile dropdown. `frontend/src/components/GlobalSearch.tsx` owns the input, ordinary and Smart Search request state, command autocomplete, result rows and keyboard behavior. Only one responsive instance is visible at a time; the hidden desktop input ignores Ctrl/Cmd+K, and the mobile header opens its existing search dropdown for that shortcut.

The separate `frontend/src/components/GlobalSearch.css` contains the palette styling. `frontend/src/lib/smart-search-ui.ts` contains a small role-aware mode detector, a bounded display/removal tokenizer, autocomplete metadata, URL builder and pure formatting helpers. It does not import the backend parser or duplicate semantic validation. Its visible command keys and examples are checked against the SS1 backend command registry by tests. The UI catalog excludes deferred investigation commands.

## Mode and request routing

`detectUiSearchMode` mirrors SS1 opt-in rules: empty input is empty; a recognized first command opts into Smart Search only for an exact `superadmin` role; unknown colon-prefixed and ordinary input stay on the ordinary path. Non-Superadmins do not get command suggestions or call `/search/smart`, even if input is manipulated. Backend authorization remains the security boundary.

Plain input continues through the prior `/search` request with active `companyId`, existing role-specific limits, Viewer offset/pagination, 220 ms debounce, abort signals, stale response guards and `/sales/:id` result navigation. Smart Search is explicit-submit only and calls `GET /search/smart` through `buildSmartSearchUrl`, which uses `URLSearchParams` for quoted and Unicode input. Changing the command, role, or user cancels or clears stale result state. Results/history are not persisted.

## Autocomplete and chips

The presentation catalog lists the currently supported SS2 keys only. Prefix suggestions include examples/descriptions. `status:` offers the four backend values; `company:` offers `all` and codes/names from the existing authorized company context. No seller or new company lookup endpoint was introduced. Tab/Enter completes the active suggestion; arrow keys navigate suggestions/results. The small UI tokenizer respects quoted whitespace and escapes for raw filter chips, removal, and syntax preflight. It is not authoritative semantic validation; SS1 backend validation remains authoritative. Chips preserve raw values and leading zeros, and company scope is labelled as requested until the API resolves it.

## Results, navigation and scope

Sale results show sale number, status, student identifiers/name, company, exact decimal grand total, original creator and Colombo date. Student results show student name/number/barcode/company and never invent a sale amount. Each row uses its returned stable record ID; duplicate barcode records are neither collapsed nor automatically opened. Smart Search sale navigation is available only when the result company matches the active company. Cross-company rows remain read-only summaries for SS4. Student detail navigation and a cross-company detail drawer are deferred.

Result pages use the SS2 `pagination.hasMore` contract and display loaded count with “Load more”; they do not imply a total. A 501 response explains that an investigation command is deferred. 401/403, ambiguous/unknown company, parser validation and generic network errors have user-facing messages without stack/database details.

## Keyboard, responsive and accessibility behavior

The existing Ctrl/Cmd+K shortcut focuses the visible input; on small screens Header first opens the existing mobile search surface. Escape closes search; Arrow keys navigate; Tab completes only when suggestions are active; Enter submits Smart Search or preserves existing ordinary result selection. Input composition is respected. The palette is nonmodal, so it does not trap focus. It uses combobox/listbox relationships, labelled search and dialog, accessible chip-removal buttons, status announcements, visible focus, touch-sized mobile results, existing breakpoints, design tokens, light theme and reduced-motion handling.

## Known limitations

- Desktop and mobile still render separate responsive `GlobalSearch` instances as the existing Header architecture did; only one is visible. The hidden one ignores the shortcut. A single shared mounted instance would require a broader Header layout change and is not necessary for the current interaction.
- Existing app tests have no React DOM interaction library. SS3 tests combine pure helper tests, source-contract assertions, existing mocked API cancellation tests, and existing responsive/accessibility source checks.
- No browser preview was started because `AuthProvider` and `CompanyProvider` fetch on application mount. Visual desktop/mobile acceptance is therefore pending an approved isolated API fixture environment.
- Smart Search result opening is restricted to active-company sale details; cross-company navigation/detail integration remains SS4. Duplicate/missing investigation queries remain SS5 and return the SS2 501 message.
