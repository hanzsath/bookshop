export interface SidebarRoute {
  to: string;
  end?: boolean;
}

const STANDARD_USER_HIDDEN_ROUTES = new Set(['/settings', '/stock', '/companies']);
const VIEWER_ALLOWED_ROUTES = new Set(['/sales', '/students']);

/** These links are omitted for standard users, independent of any custom grants. */
export function filterSidebarItemsForRole<T extends SidebarRoute>(items: readonly T[], role?: string | null): T[] {
  if (role === 'viewer') {
    return items.filter((item) => VIEWER_ALLOWED_ROUTES.has(normalizeSidebarPath(item.to)));
  }
  if (role !== 'user') return [...items];
  return items.filter((item) => !STANDARD_USER_HIDDEN_ROUTES.has(normalizeSidebarPath(item.to)));
}

const UUID_PATH_SEGMENT = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const VIEWER_DETAIL_PATH = new RegExp(`^/(sales|students)/${UUID_PATH_SEGMENT}$`, 'i');

export function isViewerFrontendPathAllowed(path: string): boolean {
  const pathname = normalizeSidebarPath(path);
  return pathname === '/sales' || pathname === '/students' || VIEWER_DETAIL_PATH.test(pathname);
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
