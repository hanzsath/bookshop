# M9F — Frontend performance evidence

**Status:** Isolated build comparison complete. No runtime benchmark was available.

## Method

Built the M0–M8 worktree to `/tmp/bookshop-ui-m9-baseline`, then rebuilt the same source/configuration after M9 to `/tmp/bookshop-ui-m9-build` using Vite 6.4.6 and the installed dependency tree. No production `dist` was used or replaced. Build outputs were measured directly; gzip totals below are the sum of each output file compressed independently, not a transfer measurement.

| Measure | Baseline | M9 | Change |
|---|---:|---:|---:|
| Transformed modules | 157 | 157 | 0 |
| Total output, raw | 1,136,234 B | 1,132,714 B | −3,520 B |
| Output, per-file gzip sum | 369,370 B | 368,508 B | −862 B |
| JavaScript, raw | 751,623 B | 751,668 B | +45 B |
| JavaScript, per-file gzip sum | 223,064 B | 223,041 B | −23 B |
| Largest JS chunk, raw | 284,845 B | 284,890 B | +45 B |
| CSS, raw | 296,451 B | 292,886 B | −3,565 B |
| CSS, per-file gzip sum | 58,570 B | 57,732 B | −838 B |
| Largest CSS asset, raw | 119,602 B | 118,467 B | −1,135 B |
| Vite reported build duration | 4.18 s | 5.18 s | +1.00 s |

The after-build was repeated without the concurrent test/type/build workload; Vite reported 5.18 seconds and `/usr/bin/time` reported 5.86 seconds including process startup. Timing is noisy and does not demonstrate a performance improvement. No Vite warning appeared in either output. The CSS reduction comes from removed keyframes and motion declarations; JavaScript is effectively unchanged except for the more specific Calculator transition class.

## Source review

- `App.tsx` lazy-loads page routes; the split route chunks remain present with the same 157 transformed modules.
- Existing pure helpers/indexes and tests cover catalogue summaries, sale item lookup, and rendering optimization contracts.
- No evidence established an unnecessary render or listener that could be optimized without risking behavior. Existing effect cleanup and request guards were left intact.
- No caching, virtualization, memoization, API behavior, state architecture or bundler settings were changed.
- No Lighthouse, Core Web Vitals, runtime responsiveness, memory, or interaction latency result was collected. The builds contain source output, not fixture-backed browser interactions.

No runtime performance claim is made from bundle or build-time measurements.
