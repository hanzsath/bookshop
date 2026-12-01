import type { calculateReports } from './calculations.js';
type ReportSet = ReturnType<typeof calculateReports>;

// Explicit DTOs prevent internal financial fields from leaking into operational responses.
export function operationalDigest(reports: ReportSet) {
  return {
    metadata: reports.stock.metadata,
    stock: reports.stock,
    distribution: reports.distribution,
    additions: reports.additions,
  };
}
