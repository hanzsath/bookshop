# M8G — Login and Maintenance

**Status:** Source review and justified login refinement complete; regression validation follows in M8I.

## Login

- Existing light login presentation, brand hierarchy, responsive layout, form states and reduced-motion behavior were retained.
- Input, password-toggle and submit focus rings now use the shared semantic focus tokens.
- Username and password handling, `autoComplete`, login request, validation, session state and redirects were not changed.

## Maintenance

The established maintenance design was reviewed and intentionally left unchanged: existing brand header, animated SVG illustration, countdown, status/error message, Asia/Colombo date/time formatting, superadmin acknowledgement and SatHSec footer remain. Maintenance routing and availability checks were not modified.

## Changed files

- `frontend/src/pages/LoginPage.css`

No MaintenancePage or maintenance component source/style file was changed.

See [M8 validation](M8-VALIDATION.md) for auth and maintenance regression results.
