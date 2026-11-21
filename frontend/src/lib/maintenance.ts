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
