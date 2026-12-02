import { SYSTEM_DEFINITION_CATALOG } from './system-definitions.js';
import type { InitializationPlan } from './system-initialization-planner.js';

export interface ExistingAccountSummary {
  roleName: string;
  isActive: boolean;
}

export interface FirstAdministratorEligibilityEvidence {
  systemPlan: InitializationPlan;
  systemCatalogVersion: number;
  systemCatalogSha256: string;
  superadminRoleExists: boolean;
  users: readonly ExistingAccountSummary[];
}

export type FirstAdministratorEligibilityCode =
  | 'eligible'
  | 'installation-not-fresh'
  | 'installation-not-verified'
  | 'catalog-incompatible'
  | 'superadmin-role-missing'
  | 'superadmin-already-exists'
  | 'existing-users-require-recovery';

export type FirstAdministratorEligibility =
  | { eligible: true; code: 'eligible' }
  | { eligible: false; code: Exclude<FirstAdministratorEligibilityCode, 'eligible'> };

export function classifyFirstAdministratorEligibility(
  evidence: FirstAdministratorEligibilityEvidence,
): FirstAdministratorEligibility {
  if (evidence.systemPlan.action === 'refuse') {
    return { eligible: false, code: 'installation-not-verified' };
  }
  if (evidence.systemCatalogVersion !== SYSTEM_DEFINITION_CATALOG.version ||
      evidence.systemCatalogSha256 !== SYSTEM_DEFINITION_CATALOG.sha256 ||
      evidence.systemPlan.catalogVersion !== SYSTEM_DEFINITION_CATALOG.version ||
      evidence.systemPlan.catalogSha256 !== SYSTEM_DEFINITION_CATALOG.sha256) {
    return { eligible: false, code: 'catalog-incompatible' };
  }
  if (evidence.systemPlan.state !== 'verified-fresh-installation') {
    return { eligible: false, code: 'installation-not-fresh' };
  }
  if (!evidence.superadminRoleExists ||
      !SYSTEM_DEFINITION_CATALOG.roles.some(({ name }) => name === 'superadmin')) {
    return { eligible: false, code: 'superadmin-role-missing' };
  }
  if (evidence.users.some(({ roleName }) => roleName === 'superadmin')) {
    return { eligible: false, code: 'superadmin-already-exists' };
  }
  if (evidence.users.length > 0) {
    return { eligible: false, code: 'existing-users-require-recovery' };
  }
  return { eligible: true, code: 'eligible' };
}
