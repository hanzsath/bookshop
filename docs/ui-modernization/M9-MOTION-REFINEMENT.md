# M9D — Motion and interaction refinement

**Status:** Source refinement complete; rendered behavior pending browser acceptance.

## Removed

- Dashboard metric stagger and chart line/bar entrance effects.
- Reports page/content/card entrance effects, repeated profit-flow row effects, and revenue/item/profit bar reveals and width transitions.
- Page-entry effects from Attendance, Salaries and Exports.
- Global New Sale tile and bill-line entrance effects that replayed across cashier content.
- Other Invoice cart-row entrance and grand-total number movement.
- Login entrance delays and continuous decorative floating motion.
- The Calculator trigger's broad `transition-all`; only color, background, border and shadow now transition over 150ms.

These changes affect presentation timing only. They do not alter calculations, selection, submission, page state, or route behavior.

## Retained

Brief button/card interaction feedback, sidebar and dropdown transitions, dialog open/close motion, toast/status feedback, the existing Other Invoice selected-item response, disclosure feedback, login error feedback, loading indicators, and the maintenance illustration/countdown remain. Existing `prefers-reduced-motion` rules remain active. No animation library or new dependency was introduced.

No repeated row or tile entrance animation is intended. Browser checks should verify reduced-motion rendering, no layout shifts, chart stability when filters change, and unchanged maintenance animation/countdown behavior.
