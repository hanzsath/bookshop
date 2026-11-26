/** Build an ID lookup that preserves Array.find's first-match behavior. */
export function indexSaleItems<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const index = new Map<string, T>();
  for (const item of items) {
    if (!index.has(item.id)) index.set(item.id, item);
  }
  return index;
}
