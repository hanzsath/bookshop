export interface SalesListResponseBase<TSale> {
  items: TSale[];
  total: number;
  limit: number;
  offset: number;
  counts: { all: number; completed: number; void: number };
}

/**
 * The aggregate completed value is restricted to finance-authorized roles and
 * is never exposed to standard users, even if a custom grant exists.
 */
export function mayIncludeCompletedSalesValue(role: string, hasFinancePermission: boolean): boolean {
  return role !== 'user' && hasFinancePermission;
}

export function buildSalesListResponse<TSale>(
  base: SalesListResponseBase<TSale>,
  completedValue: string | null,
): SalesListResponseBase<TSale> & { completedValue?: string } {
  return completedValue === null ? base : { ...base, completedValue };
}
