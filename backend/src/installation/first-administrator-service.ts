import { hashAccountPassword, type PasswordHasher } from '../lib/auth-security.js';
import {
  FirstSuperadminInputSchema,
  normalizeUserIdentity,
  type FirstSuperadminInput,
} from '../modules/users/user-rules.js';
import {
  classifyFirstAdministratorEligibility,
  type ExistingAccountSummary,
  type FirstAdministratorEligibility,
} from './first-administrator-eligibility.js';
import { SYSTEM_DEFINITION_CATALOG } from './system-definitions.js';
import {
  SystemInitializationRefused,
  verifySystemInitializationInTransaction,
  type InitializationTransaction,
} from './system-initialization-service.js';

export interface FirstAdministratorTransaction extends InitializationTransaction {
  listExistingAccounts(): Promise<readonly ExistingAccountSummary[]>;
  findSuperadminRole(): Promise<{ id: number } | null>;
  findUserByUsername(username: string): Promise<{ id: string } | null>;
  createSuperadmin(data: {
    username: string;
    passwordHash: string;
    displayName: string;
    email: string | null;
    roleId: number;
  }): Promise<{ id: string; username: string; displayName: string; isActive: boolean; roleName: string }>;
  findCreatedAccount(id: string): Promise<{
    id: string;
    username: string;
    displayName: string;
    isActive: boolean;
    roleName: string;
  } | null>;
  createBootstrapAuditEvent(event: {
    userId: null;
    action: 'installation.first_superadmin_created';
    entityType: 'user';
    entityId: string;
    details: { actorType: 'installation-bootstrap' };
  }): Promise<void>;
}

export interface FirstAdministratorAdapter {
  transaction<T>(operation: (tx: FirstAdministratorTransaction) => Promise<T>): Promise<T>;
}

export interface FirstAdministratorServiceOptions {
  adapter: FirstAdministratorAdapter;
  expectedBaseline: { id: string; version: number; sha256: string };
  hashPassword?: PasswordHasher;
}

export type FirstAdministratorErrorCode =
  | 'invalid-input'
  | 'installation-not-verified'
  | 'installation-not-fresh'
  | 'catalog-incompatible'
  | 'superadmin-role-missing'
  | 'superadmin-already-exists'
  | 'existing-users-require-recovery'
  | 'username-already-exists'
  | 'account-verification-failed'
  | 'setup-failed';

const SAFE_MESSAGES: Record<FirstAdministratorErrorCode, string> = {
  'invalid-input': 'Administrator details or password do not meet the existing account requirements.',
  'installation-not-verified': 'Installation verification failed; no account was created.',
  'installation-not-fresh': 'First-administrator setup is only available for a verified fresh installation.',
  'catalog-incompatible': 'System authorization definitions are incompatible; no account was created.',
  'superadmin-role-missing': 'The required superadmin role is unavailable; no account was created.',
  'superadmin-already-exists': 'First-administrator setup is unavailable because an administrator already exists.',
  'existing-users-require-recovery': 'Existing accounts were found; use a separately reviewed account-recovery process.',
  'username-already-exists': 'That username is already in use; no account was created.',
  'account-verification-failed': 'The new account could not be verified; the transaction was rolled back.',
  'setup-failed': 'First-administrator setup failed; no sensitive details were recorded.',
};

export class FirstAdministratorError extends Error {
  constructor(readonly code: FirstAdministratorErrorCode) {
    super(SAFE_MESSAGES[code]);
    this.name = 'FirstAdministratorError';
  }
}

function safeEligibility(txEvidence: Parameters<typeof classifyFirstAdministratorEligibility>[0]): FirstAdministratorEligibility {
  return classifyFirstAdministratorEligibility(txEvidence);
}

async function inspectEligibility(
  tx: FirstAdministratorTransaction,
  expectedBaseline: FirstAdministratorServiceOptions['expectedBaseline'],
): Promise<FirstAdministratorEligibility> {
  const systemPlan = await verifySystemInitializationInTransaction(tx, expectedBaseline);
  const accounts = await tx.listExistingAccounts();
  const role = await tx.findSuperadminRole();
  return safeEligibility({
    systemPlan,
    systemCatalogVersion: systemPlan.catalogVersion,
    systemCatalogSha256: systemPlan.catalogSha256,
    superadminRoleExists: role !== null,
    users: accounts,
  });
}

function throwEligibilityFailure(result: FirstAdministratorEligibility): never {
  if (result.eligible) throw new Error('Internal eligibility assertion failed');
  throw new FirstAdministratorError(result.code);
}

async function checkWithinTransaction(
  tx: FirstAdministratorTransaction,
  expectedBaseline: FirstAdministratorServiceOptions['expectedBaseline'],
) {
  try {
    const result = await inspectEligibility(tx, expectedBaseline);
    if (!result.eligible) throwEligibilityFailure(result);
    return result;
  } catch (error) {
    if (error instanceof FirstAdministratorError) throw error;
    if (error instanceof SystemInitializationRefused) {
      throw new FirstAdministratorError('installation-not-verified');
    }
    throw error;
  }
}

export async function checkFirstAdministratorEligibility(
  options: FirstAdministratorServiceOptions,
): Promise<FirstAdministratorEligibility> {
  try {
    return await options.adapter.transaction((tx) => inspectEligibility(tx, options.expectedBaseline));
  } catch {
    return { eligible: false, code: 'installation-not-verified' as const };
  }
}

export interface FirstAdministratorResult {
  id: string;
  username: string;
  displayName: string;
  roleName: 'superadmin';
}

export async function createFirstSuperadmin(
  options: FirstAdministratorServiceOptions,
  input: FirstSuperadminInput,
): Promise<FirstAdministratorResult> {
  const parsed = FirstSuperadminInputSchema.safeParse(input);
  if (!parsed.success) throw new FirstAdministratorError('invalid-input');
  const identity = normalizeUserIdentity(parsed.data);

  // Avoid expensive hashing for a clearly ineligible installation; the transaction rechecks below.
  const preflight = await checkFirstAdministratorEligibility(options);
  if (!preflight.eligible) throwEligibilityFailure(preflight);

  let passwordHash: string;
  try {
    passwordHash = await hashAccountPassword(parsed.data.password, options.hashPassword);
  } catch {
    throw new FirstAdministratorError('setup-failed');
  }
  try {
    return await options.adapter.transaction(async (tx) => {
      await checkWithinTransaction(tx, options.expectedBaseline);
      if (await tx.findUserByUsername(identity.username)) {
        throw new FirstAdministratorError('username-already-exists');
      }
      const role = await tx.findSuperadminRole();
      if (!role) throw new FirstAdministratorError('superadmin-role-missing');

      const created = await tx.createSuperadmin({
        username: identity.username,
        passwordHash,
        displayName: identity.displayName,
        email: identity.email,
        roleId: role.id,
      });
      const verified = await tx.findCreatedAccount(created.id);
      if (!verified || !verified.isActive || verified.username !== identity.username ||
          verified.displayName !== identity.displayName || verified.roleName !== 'superadmin') {
        throw new FirstAdministratorError('account-verification-failed');
      }
      await tx.createBootstrapAuditEvent({
        userId: null,
        action: 'installation.first_superadmin_created',
        entityType: 'user',
        entityId: verified.id,
        details: { actorType: 'installation-bootstrap' },
      });
      return {
        id: verified.id,
        username: verified.username,
        displayName: verified.displayName,
        roleName: 'superadmin',
      };
    });
  } catch (error) {
    if (error instanceof FirstAdministratorError) throw error;
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      throw new FirstAdministratorError('username-already-exists');
    }
    throw new FirstAdministratorError('setup-failed');
  }
}
