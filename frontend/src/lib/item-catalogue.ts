export const ITEM_CATALOGUE_PAGE_SIZE = 100;

export interface ItemCataloguePage<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export class ItemCatalogueResponseError extends Error {
  constructor(message = 'The Items API returned an invalid catalogue response. Ask an administrator to deploy the matching Bookshop backend, then retry.') {
    super(message);
    this.name = 'ItemCatalogueResponseError';
  }
}

function validateItemRows<T>(value: unknown): asserts value is T[] {
  if (!Array.isArray(value)) throw new ItemCatalogueResponseError();
  const valid = value.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const row = item as Record<string, unknown>;
    return typeof row.id === 'string'
      && typeof row.sku === 'string'
      && typeof row.nameEn === 'string'
      && typeof row.nameSi === 'string'
      && typeof row.isActive === 'boolean'
      && typeof row.studentBillingEnabled === 'boolean'
      && (typeof row.sellingPrice === 'string' || typeof row.sellingPrice === 'number')
      && (row.inventory == null || (
        typeof row.inventory === 'object'
        && typeof (row.inventory as Record<string, unknown>).quantity === 'number'
        && typeof (row.inventory as Record<string, unknown>).lowStockThreshold === 'number'
      ));
  });
  if (!valid) throw new ItemCatalogueResponseError('The Items API returned incomplete catalogue rows. Ask an administrator to check the backend response, then retry.');
}

export function parseItemCataloguePage<T>(payload: unknown, requestPath: string): ItemCataloguePage<T> {
  const params = new URLSearchParams(requestPath.split('?')[1] ?? '');
  const requestedLimit = Number(params.get('limit') ?? ITEM_CATALOGUE_PAGE_SIZE);
  const requestedOffset = Number(params.get('offset') ?? 0);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1
    || !Number.isInteger(requestedOffset) || requestedOffset < 0) {
    throw new ItemCatalogueResponseError('The catalogue request contains invalid pagination values.');
  }

  // Older deployed API versions returned a plain array and ignored pagination.
  // Normalize that response into a page locally so frontend/backend can roll
  // out safely in either order while the old API's own 500-row cap remains.
  if (Array.isArray(payload)) {
    validateItemRows<T>(payload);
    return {
      items: payload.slice(requestedOffset, requestedOffset + requestedLimit),
      total: payload.length,
      limit: requestedLimit,
      offset: requestedOffset,
    };
  }

  if (!payload || typeof payload !== 'object') throw new ItemCatalogueResponseError();
  const page = payload as Record<string, unknown>;
  validateItemRows<T>(page.items);
  if (!Number.isInteger(page.total) || (page.total as number) < requestedOffset + page.items.length
    || !Number.isInteger(page.limit) || (page.limit as number) < 1
    || !Number.isInteger(page.offset) || (page.offset as number) < 0) {
    throw new ItemCatalogueResponseError('The Items API returned invalid pagination metadata. Ask an administrator to check the backend response, then retry.');
  }
  if (page.limit !== requestedLimit || page.offset !== requestedOffset) {
    throw new ItemCatalogueResponseError('The Items API returned a different catalogue page than requested. Refresh the page and retry.');
  }
  return {
    items: page.items as T[],
    total: page.total as number,
    limit: page.limit as number,
    offset: page.offset as number,
  };
}

export async function requestItemCataloguePage<T>(
  fetchPage: (path: string) => Promise<unknown>,
  path: string,
): Promise<ItemCataloguePage<T>> {
  return parseItemCataloguePage<T>(await fetchPage(path), path);
}

export function buildItemCataloguePagePath(
  query: string,
  offset: number,
  studentBillingOnly = true,
): string {
  const params = new URLSearchParams({
    limit: String(ITEM_CATALOGUE_PAGE_SIZE),
    offset: String(offset),
    studentBillingOnly: String(studentBillingOnly),
  });
  if (query.trim()) params.set('q', query.trim());
  return `/items?${params.toString()}`;
}

export function appendUniqueCatalogueItems<T extends { id: string }>(current: T[], next: T[]): T[] {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !seen.has(item.id) && seen.add(item.id))];
}

export async function fetchAllItemCataloguePages<T extends { id: string }>(
  fetchPage: (path: string) => Promise<ItemCataloguePage<T>>,
  query = '',
  studentBillingOnly = true,
): Promise<ItemCataloguePage<T>> {
  const items: T[] = [];
  let offset = 0;
  let total = 0;
  let limit = ITEM_CATALOGUE_PAGE_SIZE;

  do {
    const page = await fetchPage(buildItemCataloguePagePath(query, offset, studentBillingOnly));
    limit = page.limit || ITEM_CATALOGUE_PAGE_SIZE;
    total = page.total;
    const merged = appendUniqueCatalogueItems(items, page.items);
    if (merged.length === items.length || page.items.length === 0) break;
    items.push(...merged.slice(items.length));
    offset += page.items.length;
  } while (offset < total);

  return { items, total, limit, offset: 0 };
}
