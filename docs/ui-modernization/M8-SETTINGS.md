# M8D — Settings

**Status:** Presentation changes complete; regression validation follows in M8I.

## Changes

- Existing business, logo, invoice and maintenance sections now share semantic label color, control sizing and focus treatment.
- Save/action controls use consistent control height and corner tokens.
- Existing logo file input remains bounded and readable on narrow screens.

## Preserved contracts

No setting key/default/value, business or structured bank configuration, permission gate, validation, API payload, save behavior, file type/size restriction or maintenance activation confirmation changed. No real configuration was changed and no deprecated fields were added.

## Changed files

- `frontend/src/pages/SettingsPage.css`

See [M8 validation](M8-VALIDATION.md) for settings and configuration-contract checks.
