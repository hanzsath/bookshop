# M10 — Release report

## Modernization and acceptance

M0–M9 source work and BUG-UI-001 are complete. The owner reports deployment and accepts the current interface and sidebar behavior. BUG-UI-002 was later implemented in local commit `620f1a4`; the owner reports that fix deployed and accepted. Detailed production checks and artifact identifiers are excluded from this public report and retained privately.

## Automated validation

- Frontend tests: 302 passed, 0 failed at the M10 baseline; 307 passed, 0 failed after BUG-UI-002.
- TypeScript no-emit and Tailwind CSS compilation: passed in the corresponding recorded validation runs.
- Isolated Vite production builds: passed in the corresponding milestone runs. Build timing is not a runtime performance measurement.
- `git diff --check`: passed in the corresponding reviewed changes.
- Browser/assistive-technology and PostgreSQL restore verification remain incomplete.

The test and build results are historical records for their respective source revisions, not a claim that the current deployment was rebuilt or independently checked in this document.

Obsolete local deployment backup/staging/rollback builds and temporary Bookshop build outputs were inventoried for cleanup. The deletion command was blocked by the execution safety review, so those candidates remain locally. The active deployed frontend directory was preserved. A future rollback may require rebuilding a previously verified revision; candidate directories have not been independently validated as rollback artifacts.

## Browser and accessibility limitations

Owner visual acceptance is recorded separately from formal browser testing. Full viewport, keyboard, dialogs, printing, reduced-motion, Sinhala rendering and assistive-technology coverage is not claimed. No full WCAG compliance or independent runtime performance profile is claimed.

## Repository publication

Local commits were created after scoped diff review; publication remains a separate owner decision. Review the exact outgoing range, its privacy and security implications, and remote divergence before any push. No deployment, push or history rewrite is authorized here.
