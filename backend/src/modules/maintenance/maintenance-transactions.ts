import { Prisma, type PrismaClient } from '@prisma/client';
import type { Prisma as PrismaNamespace } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { readMaintenanceState } from './maintenance-state.js';
import { MaintenanceActiveError, MaintenanceLockTimeoutError } from './maintenance-errors.js';

export { MaintenanceActiveError, MaintenanceLockTimeoutError } from './maintenance-errors.js';

/** Matches Prisma 6.19.3's interactive-transaction options shape. */
export interface MaintenanceTransactionOptions {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: PrismaNamespace.TransactionIsolationLevel;
}

export const MAINTENANCE_BUSINESS_GATE_SQL = 'LOCK TABLE public.app_settings IN ROW SHARE MODE';
export const MAINTENANCE_APP_SETTINGS_GATE_SQL = 'LOCK TABLE public.app_settings IN ROW EXCLUSIVE MODE';
export const MAINTENANCE_SETTINGS_GATE_SQL = 'LOCK TABLE public.app_settings IN EXCLUSIVE MODE';
const ACTIVATION_LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '10s'";
const RESTORE_LOCK_TIMEOUT_SQL = 'SET LOCAL lock_timeout = DEFAULT';
const SETTINGS_TX_HEADROOM_MS = 30_000;
const MIN_SETTINGS_TX_TIMEOUT_MS = 20_000;

type TransactionHost = Pick<PrismaClient, '$transaction'>;
type TransactionClient = Prisma.TransactionClient;
type TransactionOperation<T> = (tx: TransactionClient) => Promise<T>;

function isPostgresLockTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; meta?: { code?: unknown } | null };
  // PostgreSQL reports lock_timeout as SQLSTATE 55P03. Prisma's raw-query
  // wrapper reports that SQLSTATE in P2010 metadata. Do not infer from message text.
  return candidate.code === 'P2010' && candidate.meta?.code === '55P03';
}

function executeFixedSql(tx: TransactionClient, statement: string): Promise<number> {
  // Statements are constants in this module; no identifier or SQL is caller-controlled.
  if (statement === MAINTENANCE_BUSINESS_GATE_SQL) {
    return tx.$executeRaw`LOCK TABLE public.app_settings IN ROW SHARE MODE`;
  }
  if (statement === MAINTENANCE_APP_SETTINGS_GATE_SQL) {
    return tx.$executeRaw`LOCK TABLE public.app_settings IN ROW EXCLUSIVE MODE`;
  }
  if (statement === MAINTENANCE_SETTINGS_GATE_SQL) {
    return tx.$executeRaw`LOCK TABLE public.app_settings IN EXCLUSIVE MODE`;
  }
  if (statement === ACTIVATION_LOCK_TIMEOUT_SQL) {
    return tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
  }
  if (statement === RESTORE_LOCK_TIMEOUT_SQL) {
    return tx.$executeRaw`SET LOCAL lock_timeout = DEFAULT`;
  }
  throw new Error('Unsupported maintenance coordination statement');
}

export function createMaintenanceTransactionCoordinator(client: TransactionHost) {
  async function withMaintenanceProtectedTransactionUsingGate<T>(
    operation: TransactionOperation<T>,
    gate: typeof MAINTENANCE_BUSINESS_GATE_SQL | typeof MAINTENANCE_APP_SETTINGS_GATE_SQL,
    options?: MaintenanceTransactionOptions,
  ): Promise<T> {
    return client.$transaction(async (tx) => {
      // This must remain the first SQL command in the transaction. In particular,
      // do not add a SELECT or SELECT-based setting before this gate.
      await executeFixedSql(tx, gate);
      const state = await readMaintenanceState(tx);
      if (state.enabled) throw new MaintenanceActiveError();
      return operation(tx);
    }, options);
  }

  async function withMaintenanceProtectedTransaction<T>(
    operation: TransactionOperation<T>,
    options?: MaintenanceTransactionOptions,
  ): Promise<T> {
    return withMaintenanceProtectedTransactionUsingGate(operation, MAINTENANCE_BUSINESS_GATE_SQL, options);
  }

  async function withMaintenanceProtectedAppSettingsTransaction<T>(
    operation: TransactionOperation<T>,
    options?: MaintenanceTransactionOptions,
  ): Promise<T> {
    return withMaintenanceProtectedTransactionUsingGate(operation, MAINTENANCE_APP_SETTINGS_GATE_SQL, options);
  }

  async function withMaintenanceSettingsTransaction<T>(
    operation: TransactionOperation<T>,
    options?: MaintenanceTransactionOptions,
  ): Promise<T> {
    const supplied = options ? { ...options } : {};
    const timeout = supplied.timeout ?? SETTINGS_TX_HEADROOM_MS;
    if (!Number.isFinite(timeout) || timeout < MIN_SETTINGS_TX_TIMEOUT_MS) {
      throw new RangeError(`Maintenance settings transaction timeout must be at least ${MIN_SETTINGS_TX_TIMEOUT_MS}ms`);
    }
    const txOptions = { ...supplied, timeout };

    return client.$transaction(async (tx) => {
      // SET LOCAL is a utility command and does not establish a transaction
      // snapshot. It bounds only acquisition of the exclusive maintenance gate.
      await executeFixedSql(tx, ACTIVATION_LOCK_TIMEOUT_SQL);
      try {
        await executeFixedSql(tx, MAINTENANCE_SETTINGS_GATE_SQL);
      } catch (error) {
        if (isPostgresLockTimeout(error)) throw new MaintenanceLockTimeoutError(error);
        throw error;
      }
      // Restore the connection's effective default so ordinary settings work in
      // this transaction is not subject to the activation wait limit.
      await executeFixedSql(tx, RESTORE_LOCK_TIMEOUT_SQL);
      return operation(tx);
    }, txOptions);
  }

  return {
    withMaintenanceProtectedTransaction,
    withMaintenanceProtectedAppSettingsTransaction,
    withMaintenanceSettingsTransaction,
  };
}

const coordinator = createMaintenanceTransactionCoordinator(prisma);

/** Ordinary business writes use the shared gate and fail closed while active. */
export const withMaintenanceProtectedTransaction = coordinator.withMaintenanceProtectedTransaction;

/** Protected ordinary writes that also mutate app_settings take ROW EXCLUSIVE up front. */
export const withMaintenanceProtectedAppSettingsTransaction = coordinator.withMaintenanceProtectedAppSettingsTransaction;

/** Future authorized settings code uses the exclusive gate; this grants no authorization. */
export const withMaintenanceSettingsTransaction = coordinator.withMaintenanceSettingsTransaction;
