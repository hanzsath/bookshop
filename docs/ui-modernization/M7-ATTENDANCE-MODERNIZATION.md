# M7E — Attendance modernization

**Status:** Presentation changes complete; regression validation follows in M7H.

## Changes

- Attendance summaries use tabular figures.
- The horizontally and vertically scrollable register gains a visible focus treatment while its cell controls are keyboard-operated.
- Month toolbar buttons and input use the shared focus-ring tokens.
- Register date headings remain unwrapped so their date/weekday pairing stays legible.

## Preserved contracts

No month/date construction, timezone behavior, attendance status option, totals, draft state, save guard, discard confirmation, permission, endpoint or bulk payload was changed. No scheduling, biometric or automated-attendance behavior was added. Existing loading/error/empty states and reduced-motion behavior remain in place.

## Changed files

- `frontend/src/styles/AttendancePage.css`

See [M7 validation](M7-VALIDATION.md) for mocked source-contract and build checks.
