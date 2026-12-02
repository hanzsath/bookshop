# M8C — Users and Permissions

**Status:** Presentation changes complete; regression validation follows in M8I.

## Changes

- Added page-scoped Users styling for table hierarchy, filter/form control sizing, focus-aware horizontal scrolling and responsive table access.
- Improved permission manager keyboard focus and the visual distinction of disabled company controls using shared tokens.
- Reduced-motion users do not receive the Users loading pulse.

## Preserved contracts

No role, permission key, default selection, company restriction, protected-account rule, user activation/deactivation, password reset, delete confirmation, validation, payload or authorization guard changed. No user was created. Permission assignment remains per existing role/user/company controls; no bulk-assignment action was added.

## Changed files

- `frontend/src/pages/UsersPage.tsx` (page CSS import and presentation scope class only)
- `frontend/src/pages/UsersPage.css` (new)
- `frontend/src/pages/PermissionsPage.css`

See [M8 validation](M8-VALIDATION.md) for user/permission regression checks.
