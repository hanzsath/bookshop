# Bookshop Management UI 2.0 — Modernization Record

**Status:** M0 audit and M1–M9 modernization complete at source level. The owner confirms the frontend and BUG-UI-001 sidebar fix are deployed and accepts the current appearance and sidebar behavior. Formal viewport, keyboard, print and assistive-technology browser coverage remains incomplete. M10 scoped local commits are complete; no push is included.

**Scope:** Frontend audit and approved light-theme, shell/navigation, shared-component and dashboard/analytics modernization.
**Evidence date:** 2026-12-02.

This directory records the frontend baseline and modernization work. Source references and automated tests do not independently prove browser behavior, production deployment parity, runtime performance, or accessibility conformance. Owner visual acceptance is recorded separately from formal browser coverage.

## Documents

- [M0 frontend audit](M0-FRONTEND-AUDIT.md)
- [Dependency audit](DEPENDENCY-AUDIT.md)
- [Page inventory](PAGE-INVENTORY.md)
- [Component inventory](COMPONENT-INVENTORY.md)
- [CSS audit](CSS-AUDIT.md)
- [Design system proposal](DESIGN-SYSTEM-PROPOSAL.md)
- [Animation proposal](ANIMATION-PROPOSAL.md)
- [Accessibility audit](ACCESSIBILITY-AUDIT.md)
- [Performance audit](PERFORMANCE-AUDIT.md)
- [Risk register](RISK-REGISTER.md)
- [Migration roadmap](MIGRATION-ROADMAP.md)
- [Progress](PROGRESS.md)
- [M1 light-theme foundation](M1-LIGHT-THEME-FOUNDATION.md)
- [M1 design tokens](M1-DESIGN-TOKENS.md)
- [M1 validation](M1-VALIDATION.md)
- [M1 rollback](M1-ROLLBACK.md)
- [M2 application shell](M2-APPLICATION-SHELL.md)
- [M2 validation](M2-VALIDATION.md)
- [M2 rollback](M2-ROLLBACK.md)
- [M3 shared components](M3-SHARED-COMPONENTS.md)
- [M3 component catalogue](M3-COMPONENT-CATALOGUE.md)
- [M3 validation](M3-VALIDATION.md)
- [M3 rollback](M3-ROLLBACK.md)
- [M4 dashboard inventory](M4-DASHBOARD-INVENTORY.md)
- [M4 dashboard and analytics](M4-DASHBOARD-ANALYTICS.md)
- [M4 validation](M4-VALIDATION.md)
- [M4 rollback](M4-ROLLBACK.md)
- [M5 billing inventory](M5-BILLING-INVENTORY.md)
- [M5 New Sale and billing](M5-NEW-SALE-BILLING.md)
- [M5 validation](M5-VALIDATION.md)
- [M5 rollback](M5-ROLLBACK.md)
- [M6 module inventory](M6-MODULE-INVENTORY.md)
- [M6 sales modernization](M6-SALES-MODERNIZATION.md)
- [M6 students modernization](M6-STUDENTS-MODERNIZATION.md)
- [M6 items modernization](M6-ITEMS-MODERNIZATION.md)
- [M6 stock modernization](M6-STOCK-MODERNIZATION.md)
- [M6 validation](M6-VALIDATION.md)
- [M6 rollback](M6-ROLLBACK.md)
- [M7 module inventory](M7-MODULE-INVENTORY.md)
- [M7 reports modernization](M7-REPORTS-MODERNIZATION.md)
- [M7 companies modernization](M7-COMPANIES-MODERNIZATION.md)
- [M7 employees modernization](M7-EMPLOYEES-MODERNIZATION.md)
- [M7 attendance modernization](M7-ATTENDANCE-MODERNIZATION.md)
- [M7 salaries modernization](M7-SALARIES-MODERNIZATION.md)
- [M7 validation](M7-VALIDATION.md)
- [M7 rollback](M7-ROLLBACK.md)
- [M8 module inventory](M8-MODULE-INVENTORY.md)
- [M8 Other Invoices](M8-OTHER-INVOICES.md)
- [M8 users and permissions](M8-USERS-PERMISSIONS.md)
- [M8 settings](M8-SETTINGS.md)
- [M8 alerts, audit and exports](M8-ALERTS-AUDIT-EXPORTS.md)
- [M8 remaining pages](M8-REMAINING-PAGES.md)
- [M8 login and maintenance](M8-LOGIN-MAINTENANCE.md)
- [M8 validation](M8-VALIDATION.md)
- [M8 rollback](M8-ROLLBACK.md)
- [M9 frontend audit](M9-FRONTEND-AUDIT.md)
- [M9 accessibility](M9-ACCESSIBILITY.md)
- [M9 responsive layout](M9-RESPONSIVE-LAYOUT.md)
- [M9 motion refinement](M9-MOTION-REFINEMENT.md)
- [M9 CSS quality](M9-CSS-QUALITY.md)
- [M9 performance](M9-PERFORMANCE.md)
- [M9 security regression](M9-SECURITY-REGRESSION.md)
- [M9 browser acceptance checklist](M9-BROWSER-ACCEPTANCE-CHECKLIST.md)
- [M9 validation](M9-VALIDATION.md)
- [M9 rollback](M9-ROLLBACK.md)
- [M10 final review](M10-FINAL-REVIEW.md)
- [M10 owner acceptance](M10-OWNER-ACCEPTANCE.md)
- [M10 release report](M10-RELEASE-REPORT.md)
- [M10 Git publication](M10-GIT-PUBLICATION.md)
- [M10 rollback](M10-ROLLBACK.md)
- [BUG-UI-001 sidebar performance](BUG-UI-001-SIDEBAR-PERFORMANCE.md)
- [BUG-UI-002 Edit Sale Add item](BUG-UI-002-EDIT-SALE-ADD-ITEM.md)

## Scope and guardrails

M1 established the light-theme styling foundation, M2 refined the shell/navigation, M3 refined shared UI primitives, M4 modernized dashboard presentation, M5 modernized New Sale and Bill detail, M6 refined sales/students/items/stock, M7 refined reports/administration, M8 refined remaining pages, and M9 completed source-level accessibility, motion, CSS and performance refinement. No M0–M9 dependency change was made. The owner confirms production deployment and visual acceptance, including BUG-UI-001 sidebar behavior; this is not formal browser coverage or measured runtime performance. Private audit and production evidence is retained locally and excluded from commits. Do not push without a separate review of destination visibility and all outgoing commits. Preserve existing behavior, authorization, company scoping, financial calculations and warnings, payroll and attendance rules, exports, invoice printing, authentication and maintenance workflows, and Sinhala/English workflows.

BUG-UI-002's Add item correction is committed as `620f1a4`, deployed and owner-accepted per the owner-provided baseline; its last source regression validation was 307 passed, 0 failed. Browser visual verification was not independently performed. Finding statuses: **VERIFIED** means directly visible in checked-in source or package metadata; **PARTIALLY VERIFIED** means source gives evidence but runtime behavior is not established; **UNVERIFIED** needs a safe runtime/browser or deployment check; **NOT APPLICABLE** means outside the frontend audit; **BLOCKED** means evidence could not be collected within the read-only scope.
