export function shouldShowMaintenance(input: {
  enabled: boolean;
  role: string | null | undefined;
  pathname: string;
  acknowledged?: boolean;
}): boolean {
  const pathname = normalizeMaintenancePath(input.pathname);
  if (!input.enabled || pathname === '/login') return false;
  if (pathname === '/maintenance') return true;
  return !(input.role === 'superadmin' && input.acknowledged === true);
}

function normalizeMaintenancePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

export function isMaintenanceResponse(body: unknown): boolean {
  return Boolean(body && typeof body === 'object' &&
    (body as { code?: unknown }).code === 'MAINTENANCE_MODE');
}

export function isMaintenanceStatusUnavailableResponse(body: unknown): boolean {
  return Boolean(body && typeof body === 'object' &&
    (body as { code?: unknown }).code === 'MAINTENANCE_STATUS_UNAVAILABLE');
}

export function isExpectedMaintenanceResponse(body: unknown): boolean {
  return isMaintenanceResponse(body) || isMaintenanceStatusUnavailableResponse(body);
}

export function isExpectedMaintenanceApiError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('body' in error)) return false;
  return isExpectedMaintenanceResponse((error as { body?: unknown }).body);
}

let latestServiceAvailability: ServiceAvailability = 'unknown';

export function announceServiceAvailability(availability: ServiceAvailability): void {
  latestServiceAvailability = availability;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('bookshop:maintenance-status', {
    detail: { availability },
  }));
}

export function getServiceAvailability(): ServiceAvailability {
  return latestServiceAvailability;
}

export type ServiceAvailability =
  | 'unknown'
  | 'available'
  | 'maintenance'
  | 'status-unavailable'
  | 'network-error';

export function availabilityAfterStatusFailure(
  current: ServiceAvailability,
  body: unknown,
): ServiceAvailability {
  if (isMaintenanceStatusUnavailableResponse(body)) return 'status-unavailable';
  if (current === 'maintenance' || current === 'status-unavailable') return current;
  return 'network-error';
}

export function shouldShowAvailabilityScreen(input: {
  availability: ServiceAvailability;
  role: string | null | undefined;
  pathname: string;
  acknowledged?: boolean;
}): boolean {
  const pathname = normalizeMaintenancePath(input.pathname);
  if (pathname === '/login' || input.availability === 'available') return false;
  if (pathname === '/maintenance') return true;
  // Acknowledgement grants a presentation-level path through only while the
  // server has confirmed this same active maintenance period. If status cannot
  // be confirmed, fail closed instead of treating a cached acknowledgement as
  // authorization to remain in the application.
  return !(input.availability === 'maintenance' && input.role === 'superadmin' && input.acknowledged === true);
}

export interface MaintenanceAcknowledgementScope {
  userId: string;
  role: string;
  enabledAt: string;
}

export interface MaintenanceSessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const MAINTENANCE_ACKNOWLEDGEMENT_KEY = 'bookshop.maintenance-acknowledgement.v1';

function currentSessionStorage(explicit?: MaintenanceSessionStorage | null): MaintenanceSessionStorage | null {
  if (explicit !== undefined) return explicit;
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function validAcknowledgementScope(scope: MaintenanceAcknowledgementScope): boolean {
  return scope.role === 'superadmin' && scope.userId.trim().length > 0 &&
    Number.isFinite(Date.parse(scope.enabledAt)) &&
    new Date(scope.enabledAt).toISOString() === scope.enabledAt;
}

export function acknowledgeMaintenancePeriod(
  scope: MaintenanceAcknowledgementScope,
  storage?: MaintenanceSessionStorage | null,
): boolean {
  if (!validAcknowledgementScope(scope)) return false;
  const target = currentSessionStorage(storage);
  if (!target) return false;
  try {
    target.setItem(MAINTENANCE_ACKNOWLEDGEMENT_KEY, JSON.stringify(scope));
    return true;
  } catch {
    return false;
  }
}

export function hasMaintenanceAcknowledgement(
  scope: MaintenanceAcknowledgementScope,
  storage?: MaintenanceSessionStorage | null,
): boolean {
  if (!validAcknowledgementScope(scope)) return false;
  const target = currentSessionStorage(storage);
  if (!target) return false;
  try {
    const raw = target.getItem(MAINTENANCE_ACKNOWLEDGEMENT_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw) as Partial<MaintenanceAcknowledgementScope>;
    return saved.userId === scope.userId && saved.role === 'superadmin' && saved.enabledAt === scope.enabledAt;
  } catch {
    return false;
  }
}

export function clearMaintenanceAcknowledgement(storage?: MaintenanceSessionStorage | null): void {
  const target = currentSessionStorage(storage);
  if (!target) return;
  try {
    target.removeItem(MAINTENANCE_ACKNOWLEDGEMENT_KEY);
  } catch {
    // Storage can be disabled or unavailable; callers must keep access closed.
  }
}
