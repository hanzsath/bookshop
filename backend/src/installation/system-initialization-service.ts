import {
  planSystemInitialization,
  type InitializationEvidence,
  type InitializationPlan,
} from './system-initialization-planner.js';
import { SYSTEM_DEFINITION_CATALOG } from './system-definitions.js';

export interface InitializationTransaction {
  acquireInitializationLock(): Promise<void>;
  readVerifiedEvidence(): Promise<InitializationEvidence>;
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
    await tx.acquireInitializationLock();
    const evidence = await tx.readVerifiedEvidence();
    const plan = planSystemInitialization(evidence, expectedBaseline, SYSTEM_DEFINITION_CATALOG);
    if (plan.action === 'refuse') throw new SystemInitializationRefused(plan);
    return plan;
  });
}
