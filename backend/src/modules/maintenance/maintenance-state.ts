export const MAINTENANCE_SETTING_KEY = 'global_maintenance';
export const DEFAULT_MAINTENANCE_MESSAGE = 'We are carrying out scheduled maintenance. Please try again soon.';

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  enabledAt: string | null;
  enabledBy: string | null;
  updatedAt: string;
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
    };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof (value as Record<string, unknown>).enabled !== 'boolean') {
    throw new Error('Persisted maintenance state is malformed');
  }
  const raw = value as Record<string, unknown>;
  const date = (candidate: unknown): string | null =>
    typeof candidate === 'string' && Number.isFinite(Date.parse(candidate))
      ? new Date(candidate).toISOString()
      : null;
  return {
    enabled: raw.enabled === true,
    message: typeof raw.message === 'string' && raw.message.trim()
      ? raw.message.trim().slice(0, 500)
      : DEFAULT_MAINTENANCE_MESSAGE,
    enabledAt: date(raw.enabledAt),
    enabledBy: typeof raw.enabledBy === 'string' ? raw.enabledBy : null,
    updatedAt: date(raw.updatedAt) ?? new Date(0).toISOString(),
  };
}

export function maintenancePublicStatus(state: MaintenanceState) {
  return { enabled: state.enabled, message: state.message };
}

export function maintenanceAuditChange(previous: MaintenanceState, next: MaintenanceState) {
  return { previous: { ...previous }, next: { ...next } };
}

export function isMaintenanceExempt(method: string, path: string): boolean {
  const verb = method.toUpperCase();
  if (verb === 'GET' && path === '/health') return true;
  if (verb === 'GET' && path === '/maintenance/status') return true;
  if (verb === 'POST' && path === '/auth/login') return true;
  if (verb === 'POST' && path === '/auth/logout') return true;
  if (verb === 'GET' && path === '/auth/me') return true;
  // This is the sole existing n8n endpoint. It is read-only and retains its
  // independent bearer-token authentication inside the route.
  if (verb === 'GET' && path === '/automation/stock/daily-report') return true;
  return false;
}
