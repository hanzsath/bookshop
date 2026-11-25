export interface StockHistoryMovementRecord {
  quantityDelta: number;
  reason: string;
  referenceId: string | null;
}

export const MAX_STOCK_HISTORY_ROWS = 20_000;

/** Fetch all bounded movement pages so client-side history filters stay complete. */
export async function loadStockMovementPages<T extends { id: string }>(
  fetchPage: (cursor?: string) => Promise<T[]>,
  pageSize = 500,
  maxRows = MAX_STOCK_HISTORY_ROWS,
): Promise<T[]> {
  const result: T[] = [];
  let cursor: string | undefined;
  while (true) {
    const page = await fetchPage(cursor);
    if (!Array.isArray(page)) {
      throw new Error('The stock history response was incomplete. Reload and try again.');
    }
    result.push(...page);
    if (result.length > maxRows) {
      throw new Error(`This item's stock history exceeds the ${maxRows.toLocaleString()}-record display limit. Contact an administrator to review the full history.`);
    }
    if (page.length < pageSize) return result;
    const nextCursor = page.at(-1)?.id;
    if (!nextCursor || nextCursor === cursor) {
      throw new Error('Stock history pagination could not continue. Reload and try again.');
    }
    cursor = nextCursor;
  }
}

export function isStockHistoryMovement(movement: StockHistoryMovementRecord): boolean {
  if (movement.quantityDelta === 0) return false;
  if (
    movement.reason === 'sale' ||
    movement.reason === 'sale_edit' ||
    movement.reason === 'other_invoice_edit'
  ) return false;
  return movement.reason === 'void_reversal' || !movement.referenceId;
}
