import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isBootstrapTransitionAllowed,
  runBootstrap,
  type ArtifactVerification,
  type BootstrapAdapters,
  type BootstrapRequest,
  type VerifiedTargetCapability,
} from '../src/installation/bootstrap-orchestrator.js';
import { SYSTEM_DEFINITION_CATALOG } from '../src/installation/system-definitions.js';

const targetReference = 'synthetic-disposable-target';
const fingerprint = 'a'.repeat(64);
const authorization = {
  authorizationId: 'synthetic-approval-1',
  authorizedTargetReference: targetReference,
  authorizedOperation: 'fresh-install' as const,
  expiresAt: '2099-01-01T00:00:00.000Z',
};
const baseline = { id: 'bookshop-prerequisite-v1', version: 1, sha256: 'b'.repeat(64) };
const historicalMigrations = Array.from({ length: 13 }, (_, index) => ({
  name: `historical-${String(index + 1).padStart(2, '0')}`,
  sha256: `${String(index + 1).padStart(2, '0')}`.repeat(32),
}));
const forwardMigrations = Array.from({ length: 3 }, (_, index) => ({
  name: `forward-${String(index + 1).padStart(2, '0')}`,
  sha256: `${String(index + 20).padStart(2, '0')}`.repeat(32),
}));
const artifacts: ArtifactVerification = {
  status: 'verified', baseline, historicalMigrations, forwardMigrations,
  systemCatalog: { version: SYSTEM_DEFINITION_CATALOG.version, sha256: SYSTEM_DEFINITION_CATALOG.sha256 },
};
const capability: VerifiedTargetCapability = {
  targetReference, targetFingerprint: fingerprint,
  operation: 'fresh-install', authorizationReference: 'synthetic-capability-ref',
};
const systemPlan = {
  state: 'verified-fresh-installation' as const,
  action: 'no-change' as const,
  reason: 'migration-owned-system-definitions-verified',
  catalogVersion: SYSTEM_DEFINITION_CATALOG.version,
  catalogSha256: SYSTEM_DEFINITION_CATALOG.sha256,
};

function makeAdapters(options: {
  initialState?: 'empty' | 'verified-fresh' | 'verified-legacy' | 'partial' | 'conflicting' | 'unknown' | 'fresh-baseline-applied';
  confirmed?: boolean;
  artifact?: ArtifactVerification;
  reverify?: () => Promise<VerifiedTargetCapability | null>;
  acquireLock?: (run: (lease: { assertHeld(): Promise<void> }) => Promise<unknown>) => Promise<unknown>;
  failAt?: string;
  adminStatus?: 'created' | 'cancelled';
  eligibility?: boolean;
  postAdminVerified?: boolean;
} = {}) {
  const events: string[] = [];
  const maybeFail = (name: string): void => {
    events.push(name);
    if (options.failAt === name) throw new Error('synthetic adapter failure containing secret-like text');
  };
  let discoveries = 0;
  const defaultLease = async (run: (lease: { assertHeld(): Promise<void> }) => Promise<unknown>) => {
    events.push('lease-acquired');
    return run({ assertHeld: async () => { maybeFail('lease-assert'); } });
  };
  const adapters: BootstrapAdapters = {
    targets: {
      verify: async (input) => {
        events.push(`target-verify:${input.operation}`);
        if (input.operation === 'fresh-install' && input.authorization?.authorizedTargetReference !== targetReference) return null;
        return { ...capability, operation: input.operation };
      },
      reverify: options.reverify ?? (async () => {
        maybeFail('target-reverify');
        return capability;
      }),
    },
    artifacts: {
      verify: async () => { maybeFail('artifacts'); return options.artifact ?? artifacts; },
      expected: { baseline, historicalMigrations, forwardMigrations },
    },
    installations: {
      discover: async () => {
        discoveries += 1;
        maybeFail(`discover-${discoveries}`);
        return { state: options.initialState ?? 'empty', reasonCode: 'synthetic' };
      },
    },
    operator: { confirm: async () => { maybeFail('confirm'); return options.confirmed ?? true; } },
    coordination: {
      withExclusiveLease: async (_target, _operation, run) => {
        if (options.acquireLock) return options.acquireLock(run);
        return defaultLease(run);
      },
    },
    execution: {
      applyPrerequisite: async () => maybeFail('apply-prerequisite'),
      verifyPrerequisite: async () => { maybeFail('verify-prerequisite'); return true; },
      runPrismaMigrations: async () => maybeFail('run-migrations'),
      verifyMigrations: async () => { maybeFail('verify-migrations'); return true; },
      verifyFinalSchema: async () => { maybeFail('verify-schema'); return true; },
      verifyAttestation: async () => { maybeFail('verify-attestation'); return true; },
      verifySystemCatalog: async () => { maybeFail('verify-catalog'); return systemPlan; },
      checkAdministratorEligibility: async () => {
        maybeFail('check-admin-eligibility');
        return { eligible: options.eligibility ?? true, reasonCode: 'existing-users-require-recovery' };
      },
      setupFirstAdministrator: async () => {
        maybeFail('setup-admin');
        return options.adminStatus === 'cancelled'
          ? { status: 'cancelled' }
          : { status: 'created', account: { verificationReference: 'synthetic-account-ref' } };
      },
      verifyAdministrator: async () => { maybeFail('verify-admin'); return options.postAdminVerified ?? true; },
    },
  };
  return { adapters, events };
}

function freshRequest(overrides: Partial<BootstrapRequest> = {}): BootstrapRequest {
  return { mode: 'fresh-install', targetReference, operatorAuthorization: authorization, ...overrides };
}

test('plan-only produces the deterministic fresh plan and performs no execution or administrator setup', async () => {
  const { adapters, events } = makeAdapters();
  const result = await runBootstrap({ mode: 'plan-only', targetReference }, adapters);
  assert.equal(result.status, 'plan-ready');
  assert.equal(result.stage, 'PLAN_PREPARED');
  assert.equal(result.plannedStages.includes('PREREQUISITE_APPLIED'), true);
  assert.equal(events.some((event) => event.startsWith('apply-') || event === 'setup-admin'), false);
  assert.equal(result.completedStages.includes('PREREQUISITE_APPLIED'), false);
  assert.equal(JSON.stringify(result).includes(fingerprint), false);
});

test('fresh install requires structured, target-bound operator authorization', async () => {
  const { adapters, events } = makeAdapters();
  const result = await runBootstrap(freshRequest({ operatorAuthorization: undefined }), adapters);
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCategory, 'request-invalid-or-authorization-invalid');
  assert.deepEqual(events, []);
});

test('target capability must match the requested target and operation', async () => {
  const { adapters } = makeAdapters();
  adapters.targets.verify = async () => ({ ...capability, targetReference: 'different-target' });
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'failed');
  assert.equal(result.failureCategory, 'target-verification-failed');
});

test('artifact verifier must match the expected baseline, ordered migration checksums, and catalog fingerprint', async () => {
  for (const artifact of [
    { ...artifacts, baseline: { ...baseline, sha256: 'c'.repeat(64) } },
    { ...artifacts, historicalMigrations: [...historicalMigrations].reverse() },
    { ...artifacts, forwardMigrations: forwardMigrations.slice(0, 2) },
    { ...artifacts, systemCatalog: { version: 99, sha256: 'f'.repeat(64) } },
  ]) {
    const { adapters } = makeAdapters({ artifact });
    const result = await runBootstrap(freshRequest(), adapters);
    assert.equal(result.status, 'failed');
    assert.equal(result.failureCategory, 'artifact-integrity-failed');
  }
});

test('partial, conflicting, unknown, legacy and resumable-baseline states fail closed', async () => {
  for (const state of ['partial', 'conflicting', 'unknown', 'verified-legacy', 'fresh-baseline-applied'] as const) {
    const { adapters } = makeAdapters({ initialState: state });
    const result = await runBootstrap(freshRequest(), adapters);
    assert.equal(result.status, 'failed', state);
    assert.equal(result.completedStages.includes('PREREQUISITE_APPLIED'), false);
  }
});

test('fresh installation follows verified order and invokes administrator setup only after catalog eligibility', async () => {
  const { adapters, events } = makeAdapters();
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.completedStages.slice(-6), [
    'ATTESTATION_VERIFIED', 'SYSTEM_CATALOG_VERIFIED', 'ADMINISTRATOR_ELIGIBLE',
    'ADMINISTRATOR_SETUP', 'ADMINISTRATOR_CREATED', 'INSTALLATION_COMPLETE',
  ]);
  assert.ok(events.indexOf('apply-prerequisite') < events.indexOf('run-migrations'));
  assert.ok(events.indexOf('verify-catalog') < events.indexOf('check-admin-eligibility'));
  assert.ok(events.indexOf('check-admin-eligibility') < events.indexOf('setup-admin'));
  assert.equal(events.filter((event) => event === 'target-reverify').length, 4);
});

test('operator cancellation never acquires the write lease or starts execution', async () => {
  const { adapters, events } = makeAdapters({ confirmed: false });
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.completedStages.includes('OPERATOR_CONFIRMED'), false);
  assert.equal(events.includes('lease-acquired'), false);
  assert.equal(events.includes('apply-prerequisite'), false);
});

test('target identity is rechecked before prerequisite, migration, and account writes', async () => {
  const { adapters, events } = makeAdapters();
  let reverifications = 0;
  adapters.targets.reverify = async () => {
    reverifications += 1;
    events.push(`target-reverify-${reverifications}`);
    return reverifications === 3 ? { ...capability, targetFingerprint: 'd'.repeat(64) } : capability;
  };
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'recovery-required');
  assert.equal(result.failureCategory, 'target-identity-changed');
  assert.equal(events.includes('apply-prerequisite'), true);
  assert.equal(events.includes('run-migrations'), false);
  assert.equal(result.manualRecoveryRequired, true);
});

test('prerequisite or migration failures report recovery without claiming rollback or cleaning data', async () => {
  for (const failAt of ['apply-prerequisite', 'verify-prerequisite', 'run-migrations', 'verify-migrations']) {
    const { adapters, events } = makeAdapters({ failAt });
    const result = await runBootstrap(freshRequest(), adapters);
    assert.equal(result.status, 'recovery-required', failAt);
    assert.equal(result.manualRecoveryRequired, true);
    assert.equal(result.failureCategory.includes('secret-like'), false);
    assert.equal(events.some((event) => /drop|delete|reset|cleanup/i.test(event)), false);
  }
});

test('final schema, attestation, catalog, and post-migration failures require manual verification', async () => {
  for (const failAt of ['verify-schema', 'verify-attestation', 'verify-catalog', 'check-admin-eligibility']) {
    const { adapters } = makeAdapters({ failAt });
    const result = await runBootstrap(freshRequest(), adapters);
    assert.equal(result.status, 'recovery-required', failAt);
    assert.equal(result.verificationRequired, true);
  }
});

test('administrator setup cancellation leaves verified schema intact and marks setup pending', async () => {
  const { adapters } = makeAdapters({ adminStatus: 'cancelled' });
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'administrator-pending');
  assert.equal(result.administratorSetupPending, true);
  assert.equal(result.manualRecoveryRequired, false);
  assert.equal(result.completedStages.includes('MIGRATIONS_VERIFIED'), true);
  assert.equal(result.completedStages.includes('INSTALLATION_COMPLETE'), false);
});

test('resume-administrator requires fully verified fresh state and reruns verification without migrations', async () => {
  const { adapters, events } = makeAdapters({ initialState: 'verified-fresh' });
  const request = freshRequest({ mode: 'resume-administrator', operatorAuthorization: {
    ...authorization, authorizedOperation: 'resume-administrator',
  } });
  adapters.targets.verify = async (input) => ({ ...capability, operation: input.operation });
  adapters.targets.reverify = async (target) => target;
  const result = await runBootstrap(request, adapters);
  assert.equal(result.status, 'complete');
  assert.equal(events.includes('apply-prerequisite'), false);
  assert.equal(events.includes('run-migrations'), false);
});

test('resume rejects existing legacy, partial, unknown or account-ineligible states without schema writes', async () => {
  for (const state of ['verified-legacy', 'partial', 'unknown'] as const) {
    const { adapters, events } = makeAdapters({ initialState: state });
    adapters.targets.verify = async (input) => ({ ...capability, operation: input.operation });
    const request = freshRequest({ mode: 'resume-administrator', operatorAuthorization: {
      ...authorization, authorizedOperation: 'resume-administrator',
    } });
    const result = await runBootstrap(request, adapters);
    assert.equal(result.status, 'failed');
    assert.equal(events.includes('setup-admin'), false);
  }
  const { adapters, events } = makeAdapters({ initialState: 'verified-fresh', eligibility: false });
  adapters.targets.verify = async (input) => ({ ...capability, operation: input.operation });
  const request = freshRequest({ mode: 'resume-administrator', operatorAuthorization: {
    ...authorization, authorizedOperation: 'resume-administrator',
  } });
  const result = await runBootstrap(request, adapters);
  assert.equal(result.status, 'failed');
  assert.equal(events.includes('setup-admin'), false);
});

test('existing-installation verification is read-only and refuses unverified or partial states', async () => {
  const verified = makeAdapters({ initialState: 'verified-fresh' });
  const result = await runBootstrap({ mode: 'verify-existing', targetReference }, verified.adapters);
  assert.equal(result.status, 'verified-existing');
  assert.equal(result.verificationRequired, false);
  assert.equal(verified.events.some((event) => event.includes('apply-') || event === 'setup-admin'), false);
  const partial = makeAdapters({ initialState: 'partial' });
  assert.equal((await runBootstrap({ mode: 'verify-existing', targetReference }, partial.adapters)).status, 'failed');
});

test('lock acquisition or lease loss before writes fails without starting schema operations', async () => {
  const unavailable = makeAdapters({ acquireLock: async () => { throw new Error('busy'); } });
  assert.equal((await runBootstrap(freshRequest(), unavailable.adapters)).status, 'failed');
  assert.equal(unavailable.events.includes('apply-prerequisite'), false);

  const lost = makeAdapters({ failAt: 'lease-assert' });
  assert.equal((await runBootstrap(freshRequest(), lost.adapters)).status, 'failed');
  assert.equal(lost.events.includes('apply-prerequisite'), false);
});

test('a concurrent bootstrap request is rejected by the shared coordination lease', async () => {
  const { adapters, events } = makeAdapters();
  let locked = false;
  let announceFirstLock!: () => void;
  let announceFirstApply!: () => void;
  let releaseFirstRun!: () => void;
  const firstLock = new Promise<void>((resolve) => { announceFirstLock = resolve; });
  const firstApply = new Promise<void>((resolve) => { announceFirstApply = resolve; });
  const release = new Promise<void>((resolve) => { releaseFirstRun = resolve; });
  adapters.coordination.withExclusiveLease = async (_target, _operation, run) => {
    if (locked) throw new Error('coordination lock unavailable');
    locked = true;
    announceFirstLock();
    try { return await run({ assertHeld: async () => undefined }); }
    finally { locked = false; }
  };
  adapters.execution.applyPrerequisite = async () => { events.push('apply-prerequisite'); announceFirstApply(); await release; };
  const first = runBootstrap(freshRequest(), adapters);
  await firstLock;
  await firstApply;
  const second = await runBootstrap(freshRequest(), adapters);
  assert.equal(second.status, 'failed');
  assert.equal(second.failureCategory, 'adapter-operation-failed');
  assert.equal(events.filter((event) => event === 'apply-prerequisite').length, 1);
  releaseFirstRun();
  assert.equal((await first).status, 'complete');
});

test('lease loss after prerequisite application reports uncertain persistent state', async () => {
  const { adapters, events } = makeAdapters();
  let checks = 0;
  adapters.coordination.withExclusiveLease = async (_target, _operation, run) => run({
    assertHeld: async () => {
      checks += 1;
      if (checks === 3) throw new Error('lease lost');
    },
  });
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'recovery-required');
  assert.equal(events.includes('apply-prerequisite'), true);
  assert.equal(events.includes('run-migrations'), false);
});

test('administrator post-verification failure is reported as uncertain and never presented as success', async () => {
  const { adapters } = makeAdapters({ postAdminVerified: false });
  const result = await runBootstrap(freshRequest(), adapters);
  assert.equal(result.status, 'recovery-required');
  assert.equal(result.stage, 'RECOVERY_REQUIRED');
  assert.equal(result.manualRecoveryRequired, true);
});

test('verified-existing and plan outputs never include target fingerprints or authorization references', async () => {
  const { adapters } = makeAdapters({ initialState: 'verified-fresh' });
  const result = await runBootstrap({ mode: 'verify-existing', targetReference }, adapters);
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(fingerprint), false);
  assert.equal(serialized.includes(capability.authorizationReference), false);
});

test('state machine rejects skipped transitions', () => {
  assert.equal(isBootstrapTransitionAllowed('REQUEST_RECEIVED', 'REQUEST_VALIDATED'), true);
  assert.equal(isBootstrapTransitionAllowed('REQUEST_RECEIVED', 'PREREQUISITE_APPLIED'), false);
  assert.equal(isBootstrapTransitionAllowed('ADMINISTRATOR_SETUP', 'INSTALLATION_COMPLETE'), false);
});
