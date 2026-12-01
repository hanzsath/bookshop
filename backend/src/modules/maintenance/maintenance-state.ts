export const MAINTENANCE_SETTING_KEY = 'global_maintenance';
export const DEFAULT_MAINTENANCE_MESSAGE = 'We are carrying out scheduled maintenance. Please try again soon.';
const ISO_TIMESTAMP = /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  enabledAt: string | null;
  enabledBy: string | null;
  updatedAt: string;
  estimatedEndAt: string | null;
}

export interface MaintenanceSettingReader {
  appSetting: {
    findUnique(args: { where: { key: string } }): Promise<{ value: unknown } | null>;
  };
}

/** Read the setting through the supplied client; callers may pass a transaction client. */
export async function readMaintenanceState(reader: MaintenanceSettingReader): Promise<MaintenanceState> {
  const setting = await reader.appSetting.findUnique({ where: { key: MAINTENANCE_SETTING_KEY } });
  return parseMaintenanceState(setting?.value);
}

export function parseMaintenanceState(value: unknown): MaintenanceState {
  if (value === undefined) {
    return {
      enabled: false,
      message: DEFAULT_MAINTENANCE_MESSAGE,
      enabledAt: null,
      enabledBy: null,
      updatedAt: new Date(0).toISOString(),
      estimatedEndAt: null,
    };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof (value as Record<string, unknown>).enabled !== 'boolean') {
    throw new Error('Persisted maintenance state is malformed');
  }
  const raw = value as Record<string, unknown>;
  const date = (candidate: unknown): string | null => {
    if (typeof candidate !== 'string' || !ISO_TIMESTAMP.test(candidate)) return null;
    const calendarDate = candidate.slice(0, 10);
    const normalizedCalendarDate = new Date(`${calendarDate}T00:00:00.000Z`).toISOString().slice(0, 10);
    const timestamp = Date.parse(candidate);
    return normalizedCalendarDate === calendarDate && Number.isFinite(timestamp)
      ? new Date(timestamp).toISOString()
      : null;
  };
  return {
    enabled: raw.enabled === true,
    message: typeof raw.message === 'string' && raw.message.trim()
      ? raw.message.trim().slice(0, 500)
      : DEFAULT_MAINTENANCE_MESSAGE,
    enabledAt: date(raw.enabledAt),
    enabledBy: typeof raw.enabledBy === 'string' ? raw.enabledBy : null,
    updatedAt: date(raw.updatedAt) ?? new Date(0).toISOString(),
    estimatedEndAt: date(raw.estimatedEndAt),
  };
}

export function maintenancePublicStatus(state: MaintenanceState, now = new Date()) {
  return {
    enabled: state.enabled,
    message: state.message,
    enabledAt: state.enabledAt,
    estimatedEndAt: state.enabled ? state.estimatedEndAt : null,
    serverTime: now.toISOString(),
  };
}

export function maintenanceAuditChange(previous: MaintenanceState, next: MaintenanceState) {
  return { previous: { ...previous }, next: { ...next } };
}

export function isMaintenanceExempt(method: string, path: string): boolean {
  const verb = method.toUpperCase();
  const routePath = path.toLowerCase();
  if (verb === 'GET' && routePath === '/health') return true;
  if (verb === 'GET' && routePath === '/maintenance/status') return true;
  if (verb === 'POST' && routePath === '/auth/login') return true;
  if (verb === 'POST' && routePath === '/auth/logout') return true;
  if (verb === 'GET' && routePath === '/auth/me') return true;
  if (verb === 'GET' && routePath === '/maintenance/settings') return true;
  if (verb === 'PUT' && routePath === '/maintenance/settings') return true;
  // This is the sole existing n8n endpoint. It is read-only and retains its
  // independent bearer-token authentication inside the route.
  if (verb === 'GET' && routePath === '/automation/stock/daily-report') return true;
  if (verb === 'GET' && [
    '/automation/reports/stock',
    '/automation/reports/stock-distribution',
    '/automation/reports/stock-additions',
    '/automation/reports/stock-valuation',
    '/automation/reports/digest',
    '/automation/reports/stock/pdf',
    '/automation/reports/stock-distribution/pdf',
    '/automation/reports/stock-additions/pdf',
    '/automation/reports/stock-valuation/pdf',
  ].includes(routePath)) return true;
  return false;
}

/** Exact read-only endpoints superadmin may inspect while business writes are gated. */
export function isMaintenanceSuperadminReadAllowed(method: string, path: string): boolean {
  const routePath = path.toLowerCase();
  if (method.toUpperCase() !== 'GET') return isMaintenanceSuperadminReadPostAllowed(method, routePath);
  const exact = new Set([
    '/dashboard/operational', '/dashboard/command-center',
    '/companies', '/students', '/items', '/sales', '/stock', '/stock/additions/report.pdf',
    '/stock/movements', '/alerts/low-stock', '/alerts/history',
    '/other-invoices', '/other-invoices/config', '/other-invoices/items', '/other-invoices/bulk-excel',
    '/employees', '/salaries', '/attendance', '/users', '/permissions', '/search',
    '/settings/business', '/settings/packing', '/settings/other-invoices', '/settings/preferences',
    '/settings/logo', '/settings/logo/file', '/audit', '/audit/actions', '/audit/users',
    '/reports/item-sales-summary', '/reports/item-sales-summary/export.xlsx',
    '/reports/item-sales-summary/export.pdf', '/reports/overview', '/reports/overview/drilldown',
    '/reports/sales-by-company', '/reports/profit', '/reports/items', '/reports/stock',
    '/reports/export/items', '/reports/export/sales-by-company/pdf', '/reports/export/sales-by-company/excel',
    '/exports/hand-over-items/options', '/exports/company-sales/options',
  ]);
  if (exact.has(routePath)) return true;
  const patterns = [
    /^\/companies\/[^/]+$/,
    /^\/students\/[^/]+$/,
    /^\/sales\/[^/]+(?:\/edit-items|\/pdf)?$/,
    /^\/other-invoices\/[^/]+(?:\/edit|\/pdf|\/excel)?$/,
    /^\/employees\/[^/]+$/,
    /^\/permissions\/[^/]+$/,
    /^\/permissions\/roles\/(?:superadmin|admin|user|viewer)\/defaults$/,
    /^\/permissions\/users\/[^/]+\/(?:assignments|effective)$/,
    /^\/reports\/export\/company\/[^/]+$/,
    /^\/reports\/export\/sales\/[^/]+$/,
  ];
  return patterns.some((pattern) => pattern.test(routePath));
}

function isMaintenanceSuperadminReadPostAllowed(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  return new Set([
    '/items/export/pdf',
    '/exports/hand-over-items/preview',
    '/exports/hand-over-items/download',
    '/exports/company-sales/preview',
    '/exports/company-sales/student-matrix/preview',
    '/exports/company-sales/student-matrix/download',
    '/exports/company-sales/download',
  ]).has(path);
}
