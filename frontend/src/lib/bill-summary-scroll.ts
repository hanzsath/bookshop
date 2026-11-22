export interface BillSummaryScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  containerTop: number;
  containerBottom: number;
  rowTop: number;
  rowBottom: number;
}

/** Return a scroll position only when the target row is outside the bill viewport. */
export function getBillSummaryScrollTarget(
  metrics: BillSummaryScrollMetrics,
  edgePadding = 10,
): number | null {
  let delta = 0;
  if (metrics.rowTop < metrics.containerTop + edgePadding) {
    delta = metrics.rowTop - (metrics.containerTop + edgePadding);
  } else if (metrics.rowBottom > metrics.containerBottom - edgePadding) {
    delta = metrics.rowBottom - (metrics.containerBottom - edgePadding);
  } else {
    return null;
  }
  const target = Math.min(
    Math.max(metrics.scrollTop + delta, 0),
    Math.max(metrics.scrollHeight - metrics.clientHeight, 0),
  );
  return target === metrics.scrollTop ? null : target;
}
