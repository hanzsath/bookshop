# M10 — Owner acceptance record

**Date recorded:** 2026-12-02

The owner confirms that the modernized frontend and BUG-UI-001 sidebar fix were deployed, inspected in the live application, and accepted, including sidebar collapse/expand behavior. The owner reports a production frontend build of 157 modules in 4.95 seconds, PM2 `bookshop-web` and `bookshop-api` online, and production HTTPS returning HTTP 200. The owner identifies `frontend/dist.backup-sidebar-20261202-085121` as the pre-sidebar-fix frontend backup. A read-only filesystem check confirmed the directory exists and contains 58 files; no files were changed.

After this record, the owner reported BUG-UI-002 (Edit Sale Add item) deployed and accepted. The last fix validation baseline is 307 frontend tests passed, zero failed. No independent browser cycle, production API check, production build timing or database operation is claimed for BUG-UI-002 by this record; see [the bug-specific implementation and validation record](BUG-UI-002-EDIT-SALE-ADD-ITEM.md).

This document records owner acceptance and owner-reported deployment/build/smoke-check results. The backup directory's presence and file count were independently checked read-only; its contents were not restored or hash-verified. Acceptance is not a claim that every route or viewport was tested, or that keyboard navigation, dialogs, reduced motion, invoice/report printing, Sinhala rendering, screen readers or WCAG 2.2 AA were independently verified. Browser frame timing and sidebar runtime performance were not independently profiled.

The source-level and automated checks are recorded in the [M10 release report](M10-RELEASE-REPORT.md). Browser follow-up remains available in [M9 browser acceptance checklist](M9-BROWSER-ACCEPTANCE-CHECKLIST.md).
