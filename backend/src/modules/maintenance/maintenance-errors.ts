export class MaintenanceActiveError extends Error {
  readonly code = 'MAINTENANCE_MODE';
  readonly status = 503;

  constructor() {
    super('The system is temporarily unavailable for maintenance.');
    this.name = 'MaintenanceActiveError';
  }
}

export class MaintenanceLockTimeoutError extends Error {
  readonly code = 'MAINTENANCE_LOCK_TIMEOUT';
  readonly status = 503;

  constructor(cause: unknown) {
    super('Maintenance coordination could not be acquired before the lock-wait limit.', { cause });
    this.name = 'MaintenanceLockTimeoutError';
  }
}
