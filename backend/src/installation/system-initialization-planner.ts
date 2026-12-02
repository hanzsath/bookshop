import { SYSTEM_DEFINITION_CATALOG, type SystemDefinitionCatalog } from './system-definitions.js';

export type InitializationState =
  | 'verified-fresh-installation'
  | 'already-initialized'
  | 'partial-initialization'
  | 'conflicting-initialization'
  | 'legacy-installation'
  | 'unknown-installation';

export interface InitializationEvidence {
  schema: {
    verified: boolean;
    baselineId: string;
    baselineVersion: number;
    baselineSha256: string;
    schemaFingerprint: string;
    requiredObjectsComplete: boolean;
    unexpectedObjects: readonly string[];
  } | null;
  migrationState: 'verified-fresh-install' | 'verified-legacy-installation' | 'partial' | 'unknown';
  attestation: {
    origin: 'fresh' | 'legacy';
    status: 'verified' | 'pending';
    schemaFingerprint: string;
  } | null;
  records: {
    roles: readonly string[];
    permissions: readonly SystemDefinitionCatalog['permissions'][number][];
    roleDefaults: readonly SystemDefinitionCatalog['roleDefaults'][number][];
    unexpectedRoles: readonly string[];
    unexpectedPermissions: readonly string[];
    unexpectedRoleDefaults: readonly string[];
    businessRecordCount: number;
  } | null;
}

export interface InitializationPlan {
  state: InitializationState;
  action: 'no-change' | 'refuse';
  reason: string;
  catalogVersion: number;
  catalogSha256: string;
}

export function planSystemInitialization(
  evidence: InitializationEvidence,
  expectedBaseline: { id: string; version: number; sha256: string },
  catalog: SystemDefinitionCatalog = SYSTEM_DEFINITION_CATALOG,
): InitializationPlan {
  const base = { catalogVersion: catalog.version, catalogSha256: catalog.sha256 };
  const refuse = (state: InitializationState, reason: string): InitializationPlan => ({
    ...base, state, action: 'refuse', reason,
  });
  if (!evidence || !evidence.schema || !evidence.records || !evidence.attestation) {
    return refuse('unknown-installation', 'verification-evidence-incomplete');
  }
  if (!evidence.schema.verified ||
      evidence.schema.baselineId !== expectedBaseline.id ||
      evidence.schema.baselineVersion !== expectedBaseline.version ||
      evidence.schema.baselineSha256 !== expectedBaseline.sha256 ||
      !evidence.schema.requiredObjectsComplete ||
      evidence.schema.unexpectedObjects.length ||
      evidence.attestation.status !== 'verified' ||
      evidence.attestation.schemaFingerprint !== evidence.schema.schemaFingerprint) {
    return refuse('unknown-installation', 'schema-or-attestation-not-verified');
  }
  if (evidence.migrationState === 'verified-legacy-installation' || evidence.attestation.origin === 'legacy') {
    return refuse('legacy-installation', 'legacy-installation-requires-reviewed-reconciliation');
  }
  if (evidence.migrationState !== 'verified-fresh-install' || evidence.attestation.origin !== 'fresh') {
    return refuse('unknown-installation', 'migration-state-not-verified-fresh');
  }
  const records = evidence.records;
  if (records.unexpectedRoles.length || records.unexpectedPermissions.length || records.unexpectedRoleDefaults.length) {
    return refuse('conflicting-initialization', 'unexpected-system-definitions-present');
  }
  const roleNames = new Set(catalog.roles.map(({ name }) => name));
  const permissionMap = new Map(catalog.permissions.map((item) => [item.key, item]));
  const defaultMap = new Map(catalog.roleDefaults.map((item) => [`${item.role}:${item.permission}:${item.effect}`, item]));
  const rolesMatch = records.roles.length === roleNames.size && records.roles.every((name) => roleNames.has(name));
  const permissionsMatch = records.permissions.length === permissionMap.size && records.permissions.every((item) => {
    const expected = permissionMap.get(item.key);
    return expected && expected.module === item.module && expected.action === item.action &&
      expected.scope === item.scope && expected.isProtected === item.isProtected && expected.isActive === item.isActive;
  });
  const defaultsMatch = records.roleDefaults.length === defaultMap.size && records.roleDefaults.every((item) =>
    defaultMap.has(`${item.role}:${item.permission}:${item.effect}`));
  if (rolesMatch && permissionsMatch && defaultsMatch) {
    if (records.businessRecordCount === 0) {
      return {
        ...base,
        state: 'verified-fresh-installation',
        action: 'no-change',
        reason: 'migration-owned-system-definitions-verified',
      };
    }
    return { ...base, state: 'already-initialized', action: 'no-change', reason: 'system-definitions-match-catalog' };
  }
  const hasAny = records.roles.length + records.permissions.length + records.roleDefaults.length > 0;
  if (hasAny) return refuse('partial-initialization', 'system-definitions-incomplete-or-mismatched');
  if (records.businessRecordCount > 0) {
    return refuse('conflicting-initialization', 'business-records-present-without-system-definitions');
  }
  return refuse('partial-initialization', 'migration-owned-system-definitions-are-missing');
}
