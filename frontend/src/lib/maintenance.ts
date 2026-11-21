export function shouldShowMaintenance(input: {
  enabled: boolean;
  role: string | null | undefined;
  pathname: string;
}): boolean {
  return input.enabled && input.pathname !== '/login' && input.role !== 'superadmin';
}

export function isMaintenanceResponse(body: unknown): boolean {
  return Boolean(body && typeof body === 'object' &&
    (body as { code?: unknown }).code === 'MAINTENANCE_MODE');
}

export function isMaintenanceStatusUnavailableResponse(body: unknown): boolean {
  return Boolean(body && typeof body === 'object' &&
    (body as { code?: unknown }).code === 'MAINTENANCE_STATUS_UNAVAILABLE');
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
}): boolean {
  return input.pathname !== '/login' && input.role !== 'superadmin' &&
    ['maintenance', 'status-unavailable', 'network-error'].includes(input.availability);
}
