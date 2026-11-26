export interface ItemCatalogueSummarySource {
  isActive: boolean;
  inventory?: {
    quantity: number;
    lowStockThreshold: number;
  };
}

export interface ItemCatalogueSummary {
  total: number;
  active: number;
  inactive: number;
  lowStock: number;
}

/** Aggregate the catalogue counters in one pass, matching the page's prior rules. */
export function summarizeItemCatalogue<T extends ItemCatalogueSummarySource>(
  items: readonly T[],
): ItemCatalogueSummary {
  let active = 0;
  let inactive = 0;
  let lowStock = 0;

  for (const item of items) {
    if (item.isActive === true) active += 1;
    if (item.isActive === false) inactive += 1;

    const inventory = item.inventory;
    if (
      inventory &&
      Number.isFinite(inventory.quantity) &&
      Number.isFinite(inventory.lowStockThreshold) &&
      inventory.quantity > 0 &&
      inventory.quantity <= inventory.lowStockThreshold
    ) {
      lowStock += 1;
    }
  }

  return { total: items.length, active, inactive, lowStock };
}
