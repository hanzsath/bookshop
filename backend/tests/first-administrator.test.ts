import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import argon2 from 'argon2';
import {
  classifyFirstAdministratorEligibility,
  type FirstAdministratorEligibilityEvidence,
} from '../src/installation/first-administrator-eligibility.js';
import {
  createFirstSuperadmin,
  FirstAdministratorError,
  type FirstAdministratorAdapter,
  type FirstAdministratorTransaction,
} from '../src/installation/first-administrator-service.js';
import {
  NonInteractiveSetupError,
  readHiddenInput,
  runFirstAdministratorSetup,
  SetupCancelledError,
  type FirstAdministratorPrompts,
  type KeypressInput,
} from '../src/installation/first-administrator-cli.js';
import { SYSTEM_DEFINITION_CATALOG } from '../src/installation/system-definitions.js';
import { verifyLoginCredentials, hashAccountPassword } from '../src/lib/auth-security.js';
import { CreateUserSchema, FirstSuperadminInputSchema } from '../src/modules/users/user-rules.js';

const expectedBaseline = { id: 'bookshop-prerequisite', version: 1, sha256: 'b'.repeat(64) };
const completePlan = {
  state: 'verified-fresh-installation' as const,
  action: 'no-change' as const,
  reason: 'migration-owned-system-definitions-verified',
  catalogVersion: SYSTEM_DEFINITION_CATALOG.version,
  catalogSha256: SYSTEM_DEFINITION_CATALOG.sha256,
};

function eligibleEvidence(overrides: Partial<FirstAdministratorEligibilityEvidence> = {}): FirstAdministratorEligibilityEvidence {
  return {
    systemPlan: completePlan,
    systemCatalogVersion: SYSTEM_DEFINITION_CATALOG.version,
    systemCatalogSha256: SYSTEM_DEFINITION_CATALOG.sha256,
    superadminRoleExists: true,
    users: [],
    ...overrides,
  };
}

test('eligibility accepts only fully verified fresh system state with no accounts', () => {
  assert.deepEqual(classifyFirstAdministratorEligibility(eligibleEvidence()), { eligible: true, code: 'eligible' });
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemPlan: { ...completePlan, action: 'refuse', state: 'unknown-installation' },
  })).code, 'installation-not-verified');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemPlan: { ...completePlan, state: 'already-initialized' },
  })).code, 'installation-not-fresh');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemCatalogVersion: SYSTEM_DEFINITION_CATALOG.version - 1,
  })).code, 'catalog-incompatible');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemCatalogSha256: '0'.repeat(64),
  })).code, 'catalog-incompatible');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({ superadminRoleExists: false })).code, 'superadmin-role-missing');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemPlan: { ...completePlan, state: 'legacy-installation', action: 'refuse' },
  })).code, 'installation-not-verified');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemPlan: { ...completePlan, state: 'partial-initialization', action: 'refuse' },
  })).code, 'installation-not-verified');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemPlan: { ...completePlan, state: 'conflicting-initialization', action: 'refuse' },
  })).code, 'installation-not-verified');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    systemPlan: { ...completePlan, state: 'unknown-installation', action: 'refuse' },
  })).code, 'installation-not-verified');
});

test('eligibility refuses active or inactive superadmins and routes ordinary users to recovery', () => {
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    users: [{ roleName: 'superadmin', isActive: true }],
  })).code, 'superadmin-already-exists');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    users: [{ roleName: 'superadmin', isActive: false }],
  })).code, 'superadmin-already-exists');
  assert.equal(classifyFirstAdministratorEligibility(eligibleEvidence({
    users: [{ roleName: 'admin', isActive: true }],
  })).code, 'existing-users-require-recovery');
});

test('existing user validation rules and first-admin password policy remain compatible', () => {
  const valid = { username: 'Bookshop.Admin', displayName: 'Synthetic Operator', email: '', password: 'synthetic-pass' };
  assert.equal(FirstSuperadminInputSchema.safeParse(valid).success, true);
  assert.equal(FirstSuperadminInputSchema.safeParse({ ...valid, username: 'ab' }).success, false);
  assert.equal(FirstSuperadminInputSchema.safeParse({ ...valid, username: 'bad name' }).success, false);
  assert.equal(FirstSuperadminInputSchema.safeParse({ ...valid, displayName: '' }).success, false);
  assert.equal(FirstSuperadminInputSchema.safeParse({ ...valid, email: 'not-an-email' }).success, false);
  assert.equal(FirstSuperadminInputSchema.safeParse({ ...valid, password: 'short' }).success, false);
  assert.equal(FirstSuperadminInputSchema.safeParse({ ...valid, password: 'p'.repeat(201) }).success, false);
  assert.equal(CreateUserSchema.safeParse({ ...valid, roleName: 'superadmin' }).success, true);
  assert.equal(CreateUserSchema.safeParse({ ...valid, roleName: 'invalid' }).success, false);
});

function makeAdapter(options: {
  users?: Array<{ roleName: string; isActive: boolean }>;
  failAt?: string;
  serialized?: boolean;
  forceUsernameFound?: string;
  invalidInstallation?: boolean;
} = {}) {
  type State = {
    users: Array<{ id: string; username: string; displayName: string; passwordHash: string; roleName: string; isActive: boolean }>;
    audits: Array<{ userId: null; action: string; entityId: string }>;
  };
  let state: State = {
    users: (options.users ?? []).map((user, index) => ({
      id: `existing-${index}`, username: `existing-${index}`, displayName: 'Synthetic Existing',
      passwordHash: 'unread', roleName: user.roleName, isActive: user.isActive,
    })),
    audits: [],
  };
  let queue: Promise<void> = Promise.resolve();
  const calls: string[] = [];
  let accountNumber = 0;
  const baseTransaction = (): FirstAdministratorTransaction => ({
    async acquireInitializationLock(lock) {
      calls.push(`lock:${lock.namespace}:${lock.key}`);
    },
    async readVerifiedEvidence() {
      calls.push('read-installation');
      return {
        schema: {
          verified: !options.invalidInstallation, baselineId: expectedBaseline.id, baselineVersion: expectedBaseline.version,
          baselineSha256: expectedBaseline.sha256, schemaFingerprint: 'synthetic-fingerprint',
          requiredObjectsComplete: true, unexpectedObjects: [],
        },
        migrationState: 'verified-fresh-install',
        attestation: { origin: 'fresh', status: 'verified', schemaFingerprint: 'synthetic-fingerprint' },
        records: {
          roles: [...SYSTEM_DEFINITION_CATALOG.roles.map(({ name }) => name)],
          permissions: [...SYSTEM_DEFINITION_CATALOG.permissions],
          roleDefaults: [...SYSTEM_DEFINITION_CATALOG.roleDefaults],
          unexpectedRoles: [], unexpectedPermissions: [], unexpectedRoleDefaults: [],
          businessRecordCount: 0,
        },
      };
    },
    async listExistingAccounts() {
      calls.push('list-users');
      return state.users.map(({ roleName, isActive }) => ({ roleName, isActive }));
    },
    async findSuperadminRole() { calls.push('find-superadmin-role'); return { id: 1 }; },
    async findUserByUsername(username) {
      calls.push('find-username');
      if (options.forceUsernameFound === username) return { id: 'synthetic-conflict' };
      return state.users.find((user) => user.username === username) ?? null;
    },
    async createSuperadmin(data) {
      calls.push('create-user');
      if (options.failAt === 'create') throw new Error('synthetic persistence failure');
      accountNumber += 1;
      const id = `00000000-0000-4000-8000-${String(accountNumber).padStart(12, '0')}`;
      const row = { id, ...data, roleName: 'superadmin', isActive: true };
      state.users.push(row);
      return row;
    },
    async findCreatedAccount(id) {
      calls.push('verify-user');
      if (options.failAt === 'verify') return null;
      const { username, displayName, roleName, isActive } = state.users.find((row) => row.id === id)!;
      return { id, username, displayName, roleName, isActive };
    },
    async createBootstrapAuditEvent(event) {
      calls.push('audit');
      if (event.userId !== null) throw new Error('actor must not be fabricated');
      if (options.failAt === 'audit') throw new Error('synthetic audit failure');
      state.audits.push({ userId: null, action: event.action, entityId: event.entityId });
    },
  });
  const adapter: FirstAdministratorAdapter = {
    async transaction(operation) {
      if (!options.serialized) {
        const snapshot = structuredClone(state);
        try { return await operation(baseTransaction()); }
        catch (error) { state = snapshot; calls.push('rollback'); throw error; }
      }
      let release!: () => void;
      const previous = queue;
      queue = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      const snapshot = structuredClone(state);
      try { return await operation(baseTransaction()); }
      catch (error) { state = snapshot; calls.push('rollback'); throw error; }
      finally { release(); }
    },
  };
  return { adapter, calls, state: () => state, setUsers(users: Array<{ roleName: string; isActive: boolean }>) {
    state.users = users.map((user, index) => ({
      id: `existing-${index}`, username: `existing-${index}`, displayName: 'Synthetic Existing',
      passwordHash: 'unread', roleName: user.roleName, isActive: user.isActive,
    }));
  } };
}

const serviceOptions = (adapter: FirstAdministratorAdapter, hashPassword?: (value: string) => Promise<string>) => ({
  adapter, expectedBaseline, hashPassword,
});
const input = { username: 'synthetic.owner', displayName: 'Synthetic Owner', email: '', password: 'synthetic-pass' };

test('account creation hashes password, assigns only superadmin, audits as an anonymous bootstrap event, and creates no session/company', async () => {
  const fixture = makeAdapter();
  const hashed = await createFirstSuperadmin(serviceOptions(fixture.adapter, async (value) => `hash:${value}`), input);
  assert.deepEqual(hashed, {
    id: '00000000-0000-4000-8000-000000000001', username: input.username, displayName: input.displayName, roleName: 'superadmin',
  });
  assert.equal(fixture.state().users.length, 1);
  assert.equal(fixture.state().users[0].passwordHash, `hash:${input.password}`);
  assert.equal(fixture.state().audits[0].userId, null);
  assert.equal(fixture.state().audits[0].action, 'installation.first_superadmin_created');
  assert.ok(fixture.calls.includes('lock:814637:1'));
  assert.ok(fixture.calls.indexOf('read-installation') < fixture.calls.indexOf('create-user'));
  assert.ok(fixture.calls.indexOf('find-username') < fixture.calls.indexOf('create-user'));
  assert.ok(fixture.calls.indexOf('verify-user') < fixture.calls.indexOf('audit'));
  assert.equal('session' in fixture.state(), false);
});

test('existing Argon2 hashing remains compatible with existing login verification', async () => {
  const password = 'Synthetic-Pass-123';
  const hash = await hashAccountPassword(password);
  assert.equal(await argon2.verify(hash, password), true);
  assert.equal(await verifyLoginCredentials({ passwordHash: hash, isActive: true }, password), true);
  assert.equal(await verifyLoginCredentials({ passwordHash: hash, isActive: true }, 'wrong-password'), false);
});

test('invalid preflight, existing accounts and username conflict produce no user writes', async () => {
  const fixture = makeAdapter({ users: [{ roleName: 'admin', isActive: true }] });
  await assert.rejects(
    () => createFirstSuperadmin(serviceOptions(fixture.adapter, async () => 'never'), input),
    (error: unknown) => error instanceof FirstAdministratorError && error.code === 'existing-users-require-recovery',
  );
  assert.equal(fixture.calls.includes('create-user'), false);

  const duplicate = makeAdapter();
  duplicate.setUsers([{ roleName: 'viewer', isActive: true }]);
  await assert.rejects(
    () => createFirstSuperadmin(serviceOptions(duplicate.adapter), input),
    (error: unknown) => error instanceof FirstAdministratorError && error.code === 'existing-users-require-recovery',
  );
  assert.equal(duplicate.state().users.length, 1);

  const usernameCollision = makeAdapter({ forceUsernameFound: input.username });
  await assert.rejects(
    () => createFirstSuperadmin(serviceOptions(usernameCollision.adapter), input),
    (error: unknown) => error instanceof FirstAdministratorError && error.code === 'username-already-exists',
  );
  assert.equal(usernameCollision.calls.includes('create-user'), false);

  const invalid = makeAdapter({ invalidInstallation: true });
  let hashed = false;
  await assert.rejects(
    () => createFirstSuperadmin(serviceOptions(invalid.adapter, async () => { hashed = true; return 'never'; }), input),
    (error: unknown) => error instanceof FirstAdministratorError && error.code === 'installation-not-verified',
  );
  assert.equal(hashed, false);
  assert.equal(invalid.calls.includes('create-user'), false);
});

test('hashing and persistence failures return sanitized errors', async () => {
  const fixture = makeAdapter();
  await assert.rejects(
    () => createFirstSuperadmin(serviceOptions(fixture.adapter, async () => { throw new Error(input.password); }), input),
    (error: unknown) => error instanceof FirstAdministratorError &&
      error.code === 'setup-failed' && !error.message.includes(input.password),
  );
  assert.equal(fixture.calls.includes('create-user'), false);
});

test('transaction failure after user creation or verification rolls back account and audit writes', async () => {
  for (const failAt of ['create', 'verify', 'audit']) {
    const fixture = makeAdapter({ failAt });
    await assert.rejects(
      () => createFirstSuperadmin(serviceOptions(fixture.adapter, async () => 'synthetic-hash'), input),
      FirstAdministratorError,
    );
    assert.equal(fixture.state().users.length, 0);
    assert.equal(fixture.state().audits.length, 0);
    assert.ok(fixture.calls.includes('rollback'));
  }
});

test('concurrent first-superadmin requests serialize and only one succeeds', async () => {
  const fixture = makeAdapter({ serialized: true });
  const result = await Promise.allSettled([
    createFirstSuperadmin(serviceOptions(fixture.adapter, async () => 'hash-one'), input),
    createFirstSuperadmin(serviceOptions(fixture.adapter, async () => 'hash-two'), { ...input, username: 'synthetic.other' }),
  ]);
  assert.equal(result.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(fixture.state().users.length, 1);
  assert.equal(result.filter(({ status }) => status === 'rejected').length, 1);
});

class FakePrompts implements FirstAdministratorPrompts {
  readonly shown: string[] = [];
  summary: { username: string; displayName: string; email: string | null } | null = null;
  success = false;
  confirms = 0;
  throwOnSuccess = false;
  constructor(private readonly answers: string[], private readonly confirmation = true, private readonly eligible = true) {}
  assertInteractive() {}
  showIntro() { this.shown.push('intro'); }
  async ask(prompt: string) { this.shown.push(prompt); return this.answers.shift() ?? ''; }
  async askSecret(prompt: string) { this.shown.push(prompt); return this.answers.shift() ?? ''; }
  showSummary(summary: { username: string; displayName: string; email: string | null }) { this.summary = summary; }
  showSuccess() { if (this.throwOnSuccess) throw new Error('terminal output failed'); this.success = true; }
  async confirm(_prompt: string, defaultValue: false) { assert.equal(defaultValue, false); this.confirms += 1; return this.confirmation; }
}

test('interactive setup verifies first, collects hidden passwords, summarizes without password, and requires confirmation', async () => {
  const fixture = makeAdapter();
  const prompts = new FakePrompts([
    input.username, input.displayName, '', input.password, input.password,
  ]);
  const result = await runFirstAdministratorSetup(prompts, serviceOptions(fixture.adapter, async () => 'synthetic-hash'));
  assert.equal(result.status, 'created');
  assert.equal(prompts.shown[0], 'intro');
  assert.deepEqual(prompts.summary, { username: input.username, displayName: input.displayName, email: null });
  assert.equal(JSON.stringify(prompts.summary).includes(input.password), false);
  assert.equal(prompts.confirms, 1);
  assert.equal(prompts.success, true);
});

test('ineligible installations are rejected before identity or password prompts', async () => {
  const fixture = makeAdapter({ invalidInstallation: true });
  const prompts = new FakePrompts([input.username, input.displayName, '', input.password, input.password]);
  const result = await runFirstAdministratorSetup(prompts, serviceOptions(fixture.adapter));
  assert.deepEqual(result, { status: 'ineligible', reason: 'installation-not-verified' });
  assert.deepEqual(prompts.shown, ['intro']);
  assert.equal(fixture.calls.includes('create-user'), false);
});

test('a terminal write failure after commit still returns the committed account result', async () => {
  const fixture = makeAdapter();
  const prompts = new FakePrompts([input.username, input.displayName, '', input.password, input.password]);
  prompts.throwOnSuccess = true;
  const result = await runFirstAdministratorSetup(prompts, serviceOptions(fixture.adapter, async () => 'synthetic-hash'));
  assert.equal(result.status, 'created');
  assert.equal(fixture.state().users.length, 1);
});

test('default confirmation cancellation and password mismatch never create an account', async () => {
  const cancelled = makeAdapter();
  const cancelPrompts = new FakePrompts([input.username, input.displayName, '', input.password, input.password], false);
  assert.deepEqual(await runFirstAdministratorSetup(cancelPrompts, serviceOptions(cancelled.adapter)), { status: 'cancelled' });
  assert.equal(cancelled.state().users.length, 0);

  const mismatch = makeAdapter();
  const mismatchPrompts = new FakePrompts([input.username, input.displayName, '', input.password, 'different-password']);
  await assert.rejects(() => runFirstAdministratorSetup(mismatchPrompts, serviceOptions(mismatch.adapter)), FirstAdministratorError);
  assert.equal(mismatch.state().users.length, 0);

  const interrupted = makeAdapter();
  const interruptedPrompts: FirstAdministratorPrompts = {
    assertInteractive() {},
    showIntro() {},
    async ask() { return input.username; },
    async askSecret() { throw new SetupCancelledError(); },
    showSummary() {},
    showSuccess() {},
    async confirm() { return true; },
  };
  assert.deepEqual(await runFirstAdministratorSetup(interruptedPrompts, serviceOptions(interrupted.adapter)), { status: 'cancelled' });
  assert.equal(interrupted.state().users.length, 0);
});

class FakeRawInput extends EventEmitter implements KeypressInput {
  isTTY = true;
  isRaw = false;
  modes: boolean[] = [];
  setRawMode(mode: boolean) { this.isRaw = mode; this.modes.push(mode); return this; }
  resume() {
    setImmediate(() => {
      this.emit('keypress', 's', { name: 's' });
      this.emit('keypress', 'e', { name: 'e' });
      this.emit('keypress', undefined, { name: 'return' });
    });
    return this;
  }
}

test('hidden terminal input does not echo the secret and restores raw mode', async () => {
  const inputSource = new FakeRawInput();
  const output = { data: '', write(value: string) { this.data += value; return true; } };
  const secret = await readHiddenInput(inputSource, output, 'Password: ');
  assert.equal(secret, 'se');
  assert.equal(output.data.includes(secret), false);
  assert.deepEqual(inputSource.modes, [true, false]);
});

test('EOF, interruption and non-interactive input are handled safely', async () => {
  const eofInput = new FakeRawInput();
  eofInput.resume = function () { setImmediate(() => this.emit('end')); return this; };
  await assert.rejects(() => readHiddenInput(eofInput, { write: () => true }, 'Password: '), SetupCancelledError);
  assert.equal(eofInput.isRaw, false);

  const interruptedInput = new FakeRawInput();
  interruptedInput.resume = function () {
    setImmediate(() => this.emit('keypress', '\u0003', { name: 'c', ctrl: true }));
    return this;
  };
  await assert.rejects(() => readHiddenInput(interruptedInput, { write: () => true }, 'Password: '), SetupCancelledError);
  assert.equal(interruptedInput.isRaw, false);

  const nonTty = new FakeRawInput();
  nonTty.isTTY = false;
  await assert.rejects(() => readHiddenInput(nonTty, { write: () => true }, 'Password: '), NonInteractiveSetupError);

  const rawModeError = new FakeRawInput();
  rawModeError.setRawMode = function (mode: boolean) {
    this.modes.push(mode);
    if (mode) { this.isRaw = true; throw new Error('terminal failure'); }
    this.isRaw = false;
    return this;
  };
  await assert.rejects(() => readHiddenInput(rawModeError, { write: () => true }, 'Password: '), /terminal failure/);
  assert.equal(rawModeError.isRaw, false);
  assert.deepEqual(rawModeError.modes, [true, false]);
});

test('CLI modules do not register a command, setup endpoint, database adapter, or startup hook', async () => {
  const [packageJson, server, cliSource, serviceSource] = await Promise.all([
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
    readFile(new URL('../src/server.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/installation/first-administrator-cli.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/installation/first-administrator-service.ts', import.meta.url), 'utf8'),
  ]);
  assert.equal(JSON.parse(packageJson).scripts['first-admin'], undefined);
  assert.doesNotMatch(server, /first-administrator|setup/i);
  assert.doesNotMatch(cliSource + serviceSource, /PrismaClient|config\/database|new Prisma/i);
  assert.equal(SYSTEM_DEFINITION_CATALOG.version, 1);
});
