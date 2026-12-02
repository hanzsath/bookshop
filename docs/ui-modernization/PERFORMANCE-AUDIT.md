# Frontend Performance Audit

## Source evidence

- Route pages are mostly lazy-loaded in `frontend/src/App.tsx`.
- Dashboard charts use local SVG/React code (`components/DashboardAnalytics.tsx`) rather than a chart dependency.
- Frontend has a modest direct runtime dependency list: React, React DOM, Router, Turnstile.
- New Sale, Reports and Salaries have substantial UI/style surfaces; large tables and chart/report data need bounded rendering review.
- `frontend/dist` was inspected as an existing local artifact, not rebuilt. It occupied approximately 1.2 MB by directory-size inspection; largest observed JS asset about 285 KB and CSS asset about 117 KB (raw file sizes, compression and source revision unknown). These values are indicative only, not a reproducible baseline.

## Unverified

No build, bundle analyzer, browser profiler, Lighthouse, network/font request inspection, memory profiling or production artifact comparison was performed. No claim is made about LCP/INP/CLS, compressed transfer, runtime memory, or production performance.

## Recommendations

- Retain lazy routes and check chunk boundaries during approved builds.
- Use a reproducible isolated build baseline before/after each migration; never write into live `dist` during development verification.
- Audit long lists and tables for pagination/virtualization only when actual data volume warrants it; preserve exports and keyboard access.
- Prefer self-contained local CSS and avoid unnecessary component/animation libraries.
- Measure fonts: current HTML requests Google Fonts; check offline office environments, font swap and Sinhala coverage before choosing local assets.
- Inspect chart rerenders and resize observers in real browser; use memoization only when measured.
- Bound rendering and preserve skeleton/empty/error states; do not silently truncate business data.
