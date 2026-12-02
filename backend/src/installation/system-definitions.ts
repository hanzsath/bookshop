import { createHash } from 'node:crypto';
import {
  COMPANY_SCOPED_PERMISSIONS,
  PERMISSIONS,
  SYSTEM_PROTECTED_PERMISSION_KEYS,
  SYSTEM_ROLES,
} from '../lib/system-authorization-definitions.js';

export const SYSTEM_DEFINITION_CATALOG_VERSION = 1;

export interface SystemRoleDefinition {
  name: string;
}

export interface SystemPermissionDefinition {
  key: string;
  module: string;
  action: string;
  scope: 'global' | 'company';
  isProtected: boolean;
  isActive: true;
}

export interface SystemRoleDefaultDefinition {
  role: string;
  permission: string;
  effect: 'allow';
}

export interface SystemDefinitionCatalog {
  version: number;
  roles: readonly SystemRoleDefinition[];
  permissions: readonly SystemPermissionDefinition[];
  roleDefaults: readonly SystemRoleDefaultDefinition[];
  sha256: string;
}

const canonicalJson = (value: unknown) => JSON.stringify(value);

const roles = [...SYSTEM_ROLES].sort().map((name) => Object.freeze({ name }));
const companyScoped = new Set<string>(COMPANY_SCOPED_PERMISSIONS);
const protectedKeys = new Set<string>(SYSTEM_PROTECTED_PERMISSION_KEYS);
const permissions = Object.keys(PERMISSIONS).sort().map((key) => {
  const [module, action, ...invalidTail] = key.split(':');
  if (!module || !action || invalidTail.length) throw new Error(`Invalid permission identifier: ${key}`);
  return Object.freeze({
    key,
    module,
    action,
    scope: (companyScoped.has(key) ? 'company' : 'global') as 'global' | 'company',
    isProtected: protectedKeys.has(key),
    isActive: true as const,
  });
});
const roleDefaults = Object.entries(PERMISSIONS)
  .flatMap(([permission, allowedRoles]) => protectedKeys.has(permission)
    ? []
    : allowedRoles.map((role) => Object.freeze({ role, permission, effect: 'allow' as const })))
  .sort((a, b) => a.role.localeCompare(b.role) || a.permission.localeCompare(b.permission));

const catalogPayload = { version: SYSTEM_DEFINITION_CATALOG_VERSION, roles, permissions, roleDefaults };
const sha256 = createHash('sha256').update(canonicalJson(catalogPayload)).digest('hex');

export const SYSTEM_DEFINITION_CATALOG: SystemDefinitionCatalog = Object.freeze({
  ...catalogPayload,
  roles: Object.freeze(roles),
  permissions: Object.freeze(permissions),
  roleDefaults: Object.freeze(roleDefaults),
  sha256,
});

export function validateSystemDefinitionCatalog(catalog = SYSTEM_DEFINITION_CATALOG): string[] {
  const errors: string[] = [];
  const roleNames = catalog.roles.map(({ name }) => name);
  const permissionKeys = catalog.permissions.map(({ key }) => key);
  if (new Set(roleNames).size !== roleNames.length) errors.push('duplicate-role');
  if (new Set(permissionKeys).size !== permissionKeys.length) errors.push('duplicate-permission');
  if (roleNames.some((name) => !name.trim())) errors.push('empty-role');
  if (permissionKeys.some((key) => !key.trim())) errors.push('empty-permission');
  if (catalog.roleDefaults.some(({ role, permission }) =>
    !roleNames.includes(role) || !permissionKeys.includes(permission))) errors.push('invalid-role-default-reference');
  const defaults = catalog.roleDefaults.map(({ role, permission }) => `${role}:${permission}`);
  if (new Set(defaults).size !== defaults.length) errors.push('duplicate-role-default');
  if (catalog.permissions.some(({ scope }) => scope !== 'global' && scope !== 'company')) {
    errors.push('invalid-permission-scope');
  }
  if (catalog.sha256 !== createHash('sha256').update(canonicalJson({
    version: catalog.version,
    roles: catalog.roles,
    permissions: catalog.permissions,
    roleDefaults: catalog.roleDefaults,
  })).digest('hex')) errors.push('catalog-checksum-mismatch');
  return errors;
}
