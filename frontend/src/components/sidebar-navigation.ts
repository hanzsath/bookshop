export interface SidebarRoute {
  to: string;
  end?: boolean;
}

const STANDARD_USER_HIDDEN_ROUTES = new Set(['/settings', '/stock', '/companies']);

/** These links are omitted for standard users, independent of any custom grants. */
export function filterSidebarItemsForRole<T extends SidebarRoute>(items: readonly T[], role?: string | null): T[] {
  if (role !== 'user') return [...items];
  return items.filter((item) => !STANDARD_USER_HIDDEN_ROUTES.has(normalizeSidebarPath(item.to)));
}

export function normalizeSidebarPath(path: string): string {
  const pathname = path.split(/[?#]/, 1)[0] || '/';
  const normalized = `/${pathname.split('/').filter(Boolean).join('/')}`.toLowerCase();
  return normalized === '/' ? '/' : normalized.replace(/\/$/, '');
}

/** Pick the deepest currently visible sidebar route that matches the URL. */
export function resolveActiveSidebarRoute<T extends SidebarRoute>(path: string, items: T[]): string | null {
  const pathname = normalizeSidebarPath(path);
  const matches = items.filter((item) => {
    const target = normalizeSidebarPath(item.to);
    return pathname === target || (!item.end && target !== '/' && pathname.startsWith(`${target}/`));
  });
  matches.sort((left, right) => {
    const leftPath = normalizeSidebarPath(left.to);
    const rightPath = normalizeSidebarPath(right.to);
    return rightPath.length - leftPath.length;
  });
  return matches[0]?.to ?? null;
}
