import { SYSTEM_DEFINITION_CATALOG } from './system-definitions.js';
import type { InitializationPlan } from './system-initialization-planner.js';

export type BootstrapMode = 'plan-only' | 'fresh-install' | 'verify-existing' | 'resume-administrator';
export type BootstrapOperation = Exclude<BootstrapMode, 'plan-only'> | 'plan-fresh-install';

export type BootstrapStage =
  | 'REQUEST_RECEIVED'
  | 'REQUEST_VALIDATED'
  | 'TARGET_VERIFIED'
  | 'ARTIFACTS_VERIFIED'
  | 'INSTALLATION_CLASSIFIED'
  | 'PLAN_PREPARED'
  | 'OPERATOR_CONFIRMED'
  | 'COORDINATION_LOCKED'
  | 'TARGET_REVERIFIED'
  | 'INSTALLATION_RECLASSIFIED'
  | 'PREREQUISITE_APPLIED'
  | 'PREREQUISITE_VERIFIED'
  | 'MIGRATIONS_COMPLETED'
  | 'MIGRATIONS_VERIFIED'
  | 'SCHEMA_VERIFIED'
  | 'ATTESTATION_VERIFIED'
  | 'SYSTEM_CATALOG_VERIFIED'
  | 'ADMINISTRATOR_ELIGIBLE'
  | 'ADMINISTRATOR_SETUP'
  | 'ADMINISTRATOR_CREATED'
  | 'INSTALLATION_COMPLETE'
  | 'EXISTING_INSTALLATION_VERIFIED'
  | 'CANCELLED'
  | 'FAILED'
  | 'RECOVERY_REQUIRED'
  | 'ADMINISTRATOR_PENDING';

export interface OperatorAuthorization {
  authorizationId: string;
  authorizedTargetReference: string;
  authorizedOperation: 'fresh-install' | 'resume-administrator';
  expiresAt: string;
}

export interface BootstrapRequest {
  mode: BootstrapMode;
  targetReference: string;
  operatorAuthorization?: OperatorAuthorization;
  signal?: AbortSignal;
}

/** Opaque evidence issued by the target verifier; never contains a DSN or credential. */
export interface VerifiedTargetCapability {
  targetReference: string;
  targetFingerprint: string;
  operation: BootstrapOperation;
  authorizationReference: string;
}

export interface ArtifactVerification {
  status: 'verified' | 'rejected';
  baseline: { id: string; version: number; sha256: string };
  historicalMigrations: readonly { name: string; sha256: string }[];
  forwardMigrations: readonly { name: string; sha256: string }[];
  systemCatalog: { version: number; sha256: string };
  reasonCode?: string;
}

export type DiscoveredInstallationState =
  | 'empty'
  | 'fresh-baseline-applied'
  | 'verified-fresh'
  | 'verified-legacy'
  | 'partial'
  | 'conflicting'
  | 'unknown';

export interface InstallationDiscovery {
  state: DiscoveredInstallationState;
  reasonCode: string;
}

export interface BootstrapPlan {
  mode: BootstrapMode;
  planVersion: 1;
  stages: readonly BootstrapStage[];
  baseline: { id: string; version: number; sha256: string };
  migrationCount: number;
  systemCatalog: { version: number; sha256: string };
}

export interface BootstrapLease {
  /** Must fail if the process no longer owns the cross-connection lease. */
  assertHeld(): Promise<void>;
}

export interface BootstrapCreatedAccount {
  /** Opaque in-memory reference for adapter verification; never returned to callers. */
  verificationReference: string;
}

export interface BootstrapAdapters {
  targets: {
    verify(input: {
      targetReference: string;
      operation: BootstrapOperation;
      authorization?: OperatorAuthorization;
    }): Promise<VerifiedTargetCapability | null>;
    reverify(capability: VerifiedTargetCapability): Promise<VerifiedTargetCapability | null>;
  };
  artifacts: {
    verify(): Promise<ArtifactVerification>;
    expected: {
      baseline: { id: string; version: number; sha256: string };
      historicalMigrations: readonly { name: string; sha256: string }[];
      forwardMigrations: readonly { name: string; sha256: string }[];
    };
  };
  installations: {
    discover(target: VerifiedTargetCapability): Promise<InstallationDiscovery>;
  };
  operator: {
    confirm(plan: BootstrapPlan): Promise<boolean>;
  };
  coordination: {
    /** A process-wide/session lease, not the transaction-scoped account lock. */
    withExclusiveLease<T>(
      target: VerifiedTargetCapability,
      operation: BootstrapOperation,
      run: (lease: BootstrapLease) => Promise<T>,
    ): Promise<T>;
  };
  execution: {
    applyPrerequisite(target: VerifiedTargetCapability, lease: BootstrapLease, artifact: ArtifactVerification): Promise<void>;
    verifyPrerequisite(target: VerifiedTargetCapability, lease: BootstrapLease): Promise<boolean>;
    runPrismaMigrations(target: VerifiedTargetCapability, lease: BootstrapLease, artifact: ArtifactVerification): Promise<void>;
    verifyMigrations(target: VerifiedTargetCapability, lease: BootstrapLease, artifact: ArtifactVerification): Promise<boolean>;
    verifyFinalSchema(target: VerifiedTargetCapability, lease: BootstrapLease): Promise<boolean>;
    verifyAttestation(target: VerifiedTargetCapability, lease: BootstrapLease): Promise<boolean>;
    verifySystemCatalog(target: VerifiedTargetCapability, lease: BootstrapLease): Promise<InitializationPlan>;
    checkAdministratorEligibility(target: VerifiedTargetCapability, lease: BootstrapLease): Promise<{ eligible: boolean; reasonCode: string }>;
    setupFirstAdministrator(target: VerifiedTargetCapability, lease: BootstrapLease): Promise<
      | { status: 'cancelled' }
      | { status: 'created'; account: BootstrapCreatedAccount }
    >;
    verifyAdministrator(target: VerifiedTargetCapability, lease: BootstrapLease, account: BootstrapCreatedAccount): Promise<boolean>;
  };
}

export type BootstrapResultStatus =
  | 'plan-ready'
  | 'verified-existing'
  | 'complete'
  | 'administrator-pending'
  | 'cancelled'
  | 'failed'
  | 'recovery-required';

export interface BootstrapResult {
  status: BootstrapResultStatus;
  mode: BootstrapMode;
  stage: BootstrapStage;
  plannedStages: readonly BootstrapStage[];
  completedStages: readonly BootstrapStage[];
  failureCategory: string | null;
  targetVerified: boolean;
  verificationRequired: boolean;
  manualRecoveryRequired: boolean;
  administratorSetupPending: boolean;
}

export class BootstrapStageError extends Error {
  constructor(readonly safeCategory: string) {
    super('Bootstrap operation failed');
    this.name = 'BootstrapStageError';
  }
}

const FRESH_STAGES: readonly BootstrapStage[] = Object.freeze([
  'REQUEST_VALIDATED', 'TARGET_VERIFIED', 'ARTIFACTS_VERIFIED', 'INSTALLATION_CLASSIFIED',
  'PLAN_PREPARED', 'OPERATOR_CONFIRMED', 'COORDINATION_LOCKED', 'TARGET_REVERIFIED',
  'INSTALLATION_RECLASSIFIED', 'PREREQUISITE_APPLIED', 'PREREQUISITE_VERIFIED',
  'MIGRATIONS_COMPLETED', 'MIGRATIONS_VERIFIED', 'SCHEMA_VERIFIED', 'ATTESTATION_VERIFIED',
  'SYSTEM_CATALOG_VERIFIED', 'ADMINISTRATOR_ELIGIBLE', 'ADMINISTRATOR_SETUP',
  'ADMINISTRATOR_CREATED', 'INSTALLATION_COMPLETE',
]);

const RESUME_STAGES: readonly BootstrapStage[] = Object.freeze([
  'REQUEST_VALIDATED', 'TARGET_VERIFIED', 'ARTIFACTS_VERIFIED', 'INSTALLATION_CLASSIFIED',
  'PLAN_PREPARED', 'OPERATOR_CONFIRMED', 'COORDINATION_LOCKED', 'TARGET_REVERIFIED',
  'INSTALLATION_RECLASSIFIED', 'SCHEMA_VERIFIED', 'ATTESTATION_VERIFIED',
  'SYSTEM_CATALOG_VERIFIED', 'ADMINISTRATOR_ELIGIBLE', 'ADMINISTRATOR_SETUP',
  'ADMINISTRATOR_CREATED', 'INSTALLATION_COMPLETE',
]);

const ALLOWED: Readonly<Record<BootstrapStage, readonly BootstrapStage[]>> = Object.freeze({
  REQUEST_RECEIVED: ['REQUEST_VALIDATED', 'FAILED'],
  REQUEST_VALIDATED: ['TARGET_VERIFIED', 'FAILED', 'CANCELLED'],
  TARGET_VERIFIED: ['ARTIFACTS_VERIFIED', 'FAILED', 'CANCELLED'],
  ARTIFACTS_VERIFIED: ['INSTALLATION_CLASSIFIED', 'FAILED', 'CANCELLED'],
  INSTALLATION_CLASSIFIED: ['PLAN_PREPARED', 'EXISTING_INSTALLATION_VERIFIED', 'FAILED', 'CANCELLED'],
  PLAN_PREPARED: ['OPERATOR_CONFIRMED', 'CANCELLED', 'FAILED'],
  OPERATOR_CONFIRMED: ['COORDINATION_LOCKED', 'FAILED', 'CANCELLED'],
  COORDINATION_LOCKED: ['TARGET_REVERIFIED', 'FAILED', 'CANCELLED'],
  TARGET_REVERIFIED: ['INSTALLATION_RECLASSIFIED', 'FAILED', 'RECOVERY_REQUIRED', 'CANCELLED'],
  INSTALLATION_RECLASSIFIED: ['PREREQUISITE_APPLIED', 'SCHEMA_VERIFIED', 'FAILED', 'RECOVERY_REQUIRED', 'CANCELLED'],
  PREREQUISITE_APPLIED: ['PREREQUISITE_VERIFIED', 'RECOVERY_REQUIRED'],
  PREREQUISITE_VERIFIED: ['MIGRATIONS_COMPLETED', 'RECOVERY_REQUIRED'],
  MIGRATIONS_COMPLETED: ['MIGRATIONS_VERIFIED', 'RECOVERY_REQUIRED'],
  MIGRATIONS_VERIFIED: ['SCHEMA_VERIFIED', 'RECOVERY_REQUIRED'],
  SCHEMA_VERIFIED: ['ATTESTATION_VERIFIED', 'RECOVERY_REQUIRED'],
  ATTESTATION_VERIFIED: ['SYSTEM_CATALOG_VERIFIED', 'RECOVERY_REQUIRED'],
  SYSTEM_CATALOG_VERIFIED: ['ADMINISTRATOR_ELIGIBLE', 'RECOVERY_REQUIRED'],
  ADMINISTRATOR_ELIGIBLE: ['ADMINISTRATOR_SETUP', 'RECOVERY_REQUIRED'],
  ADMINISTRATOR_SETUP: ['ADMINISTRATOR_CREATED', 'ADMINISTRATOR_PENDING', 'RECOVERY_REQUIRED'],
  ADMINISTRATOR_CREATED: ['INSTALLATION_COMPLETE', 'RECOVERY_REQUIRED'],
  INSTALLATION_COMPLETE: [],
  EXISTING_INSTALLATION_VERIFIED: [],
  CANCELLED: [],
  FAILED: [],
  RECOVERY_REQUIRED: [],
  ADMINISTRATOR_PENDING: [],
});

export function isBootstrapTransitionAllowed(from: BootstrapStage, to: BootstrapStage): boolean {
  return ALLOWED[from].includes(to);
}

function modeOperation(mode: BootstrapMode): BootstrapOperation {
  if (mode === 'plan-only') return 'plan-fresh-install';
  return mode;
}

function requestIsValid(request: BootstrapRequest): boolean {
  if (!request.targetReference.trim()) return false;
  if ((request.mode === 'fresh-install' || request.mode === 'resume-administrator')) {
    const auth = request.operatorAuthorization;
    if (!auth || !auth.authorizationId.trim() || !auth.authorizedTargetReference.trim() ||
        auth.authorizedTargetReference !== request.targetReference || auth.authorizedOperation !== request.mode ||
        !Number.isFinite(Date.parse(auth.expiresAt)) || Date.parse(auth.expiresAt) <= Date.now()) return false;
  }
  return true;
}

function validateArtifacts(artifact: ArtifactVerification, adapters: BootstrapAdapters): boolean {
  const expected = adapters.artifacts.expected;
  const sameList = (actual: readonly { name: string; sha256: string }[], items: readonly { name: string; sha256: string }[]) =>
    actual.length === items.length && actual.every((entry, index) => entry.name === items[index].name &&
      entry.sha256 === items[index].sha256 && /^[a-f0-9]{64}$/.test(entry.sha256));
  return artifact.status === 'verified' &&
    artifact.baseline.id === expected.baseline.id &&
    artifact.baseline.version === expected.baseline.version &&
    artifact.baseline.sha256 === expected.baseline.sha256 && /^[a-f0-9]{64}$/.test(artifact.baseline.sha256) &&
    sameList(artifact.historicalMigrations, expected.historicalMigrations) &&
    sameList(artifact.forwardMigrations, expected.forwardMigrations) &&
    artifact.historicalMigrations.length === 13 && artifact.forwardMigrations.length === 3 &&
    artifact.systemCatalog.version === SYSTEM_DEFINITION_CATALOG.version &&
    artifact.systemCatalog.sha256 === SYSTEM_DEFINITION_CATALOG.sha256;
}

function capabilityMatches(capability: VerifiedTargetCapability, request: BootstrapRequest, operation: BootstrapOperation): boolean {
  return capability.targetReference === request.targetReference &&
    capability.operation === operation &&
    /^[a-f0-9]{64}$/.test(capability.targetFingerprint) &&
    capability.authorizationReference.trim().length > 0;
}

function result(input: Omit<BootstrapResult, 'plannedStages' | 'completedStages'> & {
  plannedStages?: readonly BootstrapStage[]; completedStages?: readonly BootstrapStage[];
}): BootstrapResult {
  return {
    ...input,
    plannedStages: input.plannedStages ?? [],
    completedStages: input.completedStages ?? [],
  };
}

/** Coordinates only injected contracts. This module has no database or subprocess imports. */
export async function runBootstrap(request: BootstrapRequest, adapters: BootstrapAdapters): Promise<BootstrapResult> {
  let stage: BootstrapStage = 'REQUEST_RECEIVED';
  const completed: BootstrapStage[] = [];
  let planned: readonly BootstrapStage[] = [];
  let targetVerified = false;
  let writeAttempted = false;
  let adminPending = false;
  const advance = (next: BootstrapStage) => {
    if (!isBootstrapTransitionAllowed(stage, next)) throw new BootstrapStageError('invalid-state-transition');
    stage = next;
    if (!['FAILED', 'RECOVERY_REQUIRED', 'CANCELLED', 'ADMINISTRATOR_PENDING'].includes(next)) completed.push(next);
  };
  const makeResult = (status: BootstrapResultStatus, failureCategory: string | null = null) => result({
    status, mode: request.mode, stage, plannedStages: planned, completedStages: completed,
    failureCategory, targetVerified,
    verificationRequired: status === 'recovery-required' || status === 'administrator-pending',
    manualRecoveryRequired: status === 'recovery-required',
    administratorSetupPending: adminPending || status === 'administrator-pending',
  });
  const checkCancelled = () => {
    if (request.signal?.aborted) throw new BootstrapStageError('operation-cancelled');
  };
  const currentStage = (): BootstrapStage => stage;
  const failureCategory = (category: string) => {
    const known = new Set([
      'request-invalid-or-authorization-invalid', 'target-verification-failed', 'artifact-integrity-failed', 'coordination-lock-unavailable',
      'installation-empty', 'installation-fresh-baseline-applied', 'installation-verified-fresh',
      'installation-verified-legacy', 'installation-partial', 'installation-conflicting', 'installation-unknown',
      'resume-requires-verified-fresh-installation:empty', 'resume-requires-verified-fresh-installation:fresh-baseline-applied',
      'resume-requires-verified-fresh-installation:verified-legacy', 'resume-requires-verified-fresh-installation:partial',
      'resume-requires-verified-fresh-installation:conflicting', 'resume-requires-verified-fresh-installation:unknown',
      'target-identity-changed', 'installation-changed:verified-fresh', 'installation-changed:verified-legacy',
      'installation-changed:fresh-baseline-applied', 'installation-changed:partial', 'installation-changed:conflicting',
      'installation-changed:unknown', 'resume-state-changed:empty', 'resume-state-changed:fresh-baseline-applied',
      'resume-state-changed:verified-legacy', 'resume-state-changed:partial', 'resume-state-changed:conflicting',
      'resume-state-changed:unknown', 'prerequisite-verification-failed', 'migration-verification-failed',
      'final-schema-verification-failed', 'attestation-verification-failed', 'system-catalog-verification-failed',
      'administrator-ineligible', 'administrator-post-verification-failed', 'operation-cancelled',
      'invalid-state-transition', 'operation-failed', 'adapter-operation-failed',
    ]);
    return known.has(category) ? category : 'operation-failed';
  };
  const reverifyTarget = async (target: VerifiedTargetCapability, lease: BootstrapLease) => {
    await lease.assertHeld();
    const verified = await adapters.targets.reverify(target);
    if (!verified || !capabilityMatches(verified, request, operationForRequest) ||
        verified.targetFingerprint !== target.targetFingerprint ||
        verified.authorizationReference !== target.authorizationReference) {
      targetVerified = false;
      throw new BootstrapStageError('target-identity-changed');
    }
  };
  const operationForRequest = modeOperation(request.mode);

  try {
    if (!requestIsValid(request)) throw new BootstrapStageError('request-invalid-or-authorization-invalid');
    advance('REQUEST_VALIDATED');
    checkCancelled();

    const operation = modeOperation(request.mode);
    const capability = await adapters.targets.verify({
      targetReference: request.targetReference,
      operation,
      ...(request.operatorAuthorization ? { authorization: request.operatorAuthorization } : {}),
    });
    if (!capability || !capabilityMatches(capability, request, operation)) throw new BootstrapStageError('target-verification-failed');
    targetVerified = true;
    advance('TARGET_VERIFIED');
    checkCancelled();

    const artifacts = await adapters.artifacts.verify();
    if (!validateArtifacts(artifacts, adapters)) throw new BootstrapStageError('artifact-integrity-failed');
    advance('ARTIFACTS_VERIFIED');
    checkCancelled();

    let discovery = await adapters.installations.discover(capability);
    advance('INSTALLATION_CLASSIFIED');

    if (request.mode === 'verify-existing') {
      if (discovery.state !== 'verified-fresh' && discovery.state !== 'verified-legacy') {
        throw new BootstrapStageError(`installation-${discovery.state}`);
      }
      advance('EXISTING_INSTALLATION_VERIFIED');
      return makeResult('verified-existing');
    }

    if (request.mode === 'plan-only' && discovery.state !== 'empty') {
      throw new BootstrapStageError(`installation-${discovery.state}`);
    }
    if (request.mode === 'fresh-install' && discovery.state !== 'empty') {
      throw new BootstrapStageError(`installation-${discovery.state}`);
    }
    if (request.mode === 'resume-administrator' && discovery.state !== 'verified-fresh') {
      throw new BootstrapStageError(`resume-requires-verified-fresh-installation:${discovery.state}`);
    }

    planned = request.mode === 'resume-administrator' ? RESUME_STAGES : FRESH_STAGES;
    advance('PLAN_PREPARED');
    if (request.mode === 'plan-only') return makeResult('plan-ready');

    checkCancelled();
    if (!await adapters.operator.confirm({
      mode: request.mode,
      planVersion: 1,
      stages: planned,
      baseline: artifacts.baseline,
      migrationCount: artifacts.historicalMigrations.length + artifacts.forwardMigrations.length,
      systemCatalog: artifacts.systemCatalog,
    })) {
      advance('CANCELLED');
      return makeResult('cancelled');
    }
    advance('OPERATOR_CONFIRMED');

    const executeUnderLease = async (lease: BootstrapLease): Promise<BootstrapResult> => {
      advance('COORDINATION_LOCKED');
      await reverifyTarget(capability, lease);
      const currentTarget = capability;
      targetVerified = true;
      advance('TARGET_REVERIFIED');

      discovery = await adapters.installations.discover(currentTarget);
      if (request.mode === 'fresh-install' && discovery.state !== 'empty') {
        throw new BootstrapStageError(`installation-changed:${discovery.state}`);
      }
      if (request.mode === 'resume-administrator' && discovery.state !== 'verified-fresh') {
        throw new BootstrapStageError(`resume-state-changed:${discovery.state}`);
      }
      advance('INSTALLATION_RECLASSIFIED');

      if (request.mode === 'fresh-install') {
        checkCancelled();
        await reverifyTarget(currentTarget, lease);
        writeAttempted = true;
        await adapters.execution.applyPrerequisite(currentTarget, lease, artifacts);
        advance('PREREQUISITE_APPLIED');
        if (!await adapters.execution.verifyPrerequisite(currentTarget, lease)) throw new BootstrapStageError('prerequisite-verification-failed');
        advance('PREREQUISITE_VERIFIED');

        checkCancelled();
        await reverifyTarget(currentTarget, lease);
        await adapters.execution.runPrismaMigrations(currentTarget, lease, artifacts);
        advance('MIGRATIONS_COMPLETED');
        if (!await adapters.execution.verifyMigrations(currentTarget, lease, artifacts)) throw new BootstrapStageError('migration-verification-failed');
        advance('MIGRATIONS_VERIFIED');
      }

      checkCancelled();
      if (!await adapters.execution.verifyFinalSchema(currentTarget, lease)) throw new BootstrapStageError('final-schema-verification-failed');
      advance('SCHEMA_VERIFIED');
      if (!await adapters.execution.verifyAttestation(currentTarget, lease)) throw new BootstrapStageError('attestation-verification-failed');
      advance('ATTESTATION_VERIFIED');

      const catalogPlan = await adapters.execution.verifySystemCatalog(currentTarget, lease);
      if (catalogPlan.action === 'refuse' || catalogPlan.state !== 'verified-fresh-installation' ||
          catalogPlan.catalogVersion !== artifacts.systemCatalog.version ||
          catalogPlan.catalogSha256 !== artifacts.systemCatalog.sha256) throw new BootstrapStageError('system-catalog-verification-failed');
      advance('SYSTEM_CATALOG_VERIFIED');

      const eligibility = await adapters.execution.checkAdministratorEligibility(currentTarget, lease);
      if (!eligibility.eligible) throw new BootstrapStageError(`administrator-ineligible:${eligibility.reasonCode}`);
      advance('ADMINISTRATOR_ELIGIBLE');

      checkCancelled();
      advance('ADMINISTRATOR_SETUP');
      await reverifyTarget(currentTarget, lease);
      writeAttempted = true;
      const setup = await adapters.execution.setupFirstAdministrator(currentTarget, lease);
      if (setup.status === 'cancelled') {
        adminPending = true;
        advance('ADMINISTRATOR_PENDING');
        return makeResult('administrator-pending');
      }
      advance('ADMINISTRATOR_CREATED');
      if (!await adapters.execution.verifyAdministrator(currentTarget, lease, setup.account)) {
        throw new BootstrapStageError('administrator-post-verification-failed');
      }
      advance('INSTALLATION_COMPLETE');
      return makeResult('complete');
    };

    return await adapters.coordination.withExclusiveLease(capability, operation, executeUnderLease);
  } catch (error) {
      const safeCategory = failureCategory(error instanceof BootstrapStageError ? error.safeCategory : 'adapter-operation-failed');
    const failedAt = currentStage();
    if (safeCategory === 'operation-cancelled' && !writeAttempted) {
      if (isBootstrapTransitionAllowed(failedAt, 'CANCELLED')) advance('CANCELLED');
      return makeResult('cancelled');
    }
    if (writeAttempted || failedAt === 'ADMINISTRATOR_SETUP' || failedAt === 'ADMINISTRATOR_CREATED') {
      if (isBootstrapTransitionAllowed(failedAt, 'RECOVERY_REQUIRED')) advance('RECOVERY_REQUIRED');
      else if (failedAt !== 'RECOVERY_REQUIRED') stage = 'RECOVERY_REQUIRED';
      return makeResult('recovery-required', safeCategory);
    }
    if (isBootstrapTransitionAllowed(failedAt, 'FAILED')) advance('FAILED');
    else stage = 'FAILED';
    return makeResult('failed', safeCategory);
  }
}
