import {
  planSystemInitialization,
  type InitializationEvidence,
  type InitializationPlan,
} from './system-initialization-planner.js';
import { SYSTEM_DEFINITION_CATALOG } from './system-definitions.js';

export interface InitializationTransaction {
  acquireInitializationLock(lock: Readonly<{ namespace: number; key: number }>): Promise<void>;
  readVerifiedEvidence(): Promise<InitializationEvidence>;
}

/** Shares the account-management transaction lock already used for user mutations. */
export const INITIALIZATION_ADVISORY_LOCK = Object.freeze({ namespace: 814637, key: 1 });

export async function verifySystemInitializationInTransaction(
  tx: InitializationTransaction,
  expectedBaseline: { id: string; version: number; sha256: string },
) {
  await tx.acquireInitializationLock(INITIALIZATION_ADVISORY_LOCK);
  const evidence = await tx.readVerifiedEvidence();
  const plan = planSystemInitialization(evidence, expectedBaseline, SYSTEM_DEFINITION_CATALOG);
  if (plan.action === 'refuse') throw new SystemInitializationRefused(plan);
  return plan;
}

export interface InitializationAdapter {
  transaction<T>(operation: (tx: InitializationTransaction) => Promise<T>): Promise<T>;
}

export interface InitializationServiceOptions {
  adapter: InitializationAdapter;
  expectedBaseline: { id: string; version: number; sha256: string };
}

export class SystemInitializationRefused extends Error {
  constructor(readonly plan: InitializationPlan) {
    super(`System initialization refused: ${plan.reason}`);
    this.name = 'SystemInitializationRefused';
  }
}

/** Read-only guarded verification; migrations own all mandatory role/permission writes. */
export async function verifySystemInitialization({ adapter, expectedBaseline }: InitializationServiceOptions) {
  return adapter.transaction(async (tx) => {
    return verifySystemInitializationInTransaction(tx, expectedBaseline);
  });
}
