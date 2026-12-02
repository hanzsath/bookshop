/** Canonical source for the authorization defaults used by runtime checks. */
export const SYSTEM_ROLES = ['superadmin', 'admin', 'user', 'viewer'] as const;
export type SystemRole = (typeof SYSTEM_ROLES)[number];

export const PERMISSIONS: Record<string, string[]> = {
  'users:manage': ['superadmin'],
  'audit:view': ['superadmin', 'admin'],
  'sales:edit': ['superadmin', 'admin', 'user'],
  'sales:void': ['superadmin', 'admin'],
  'stock:adjust': ['superadmin', 'admin', 'user'],
  'sales:create': ['superadmin', 'admin', 'user'],
  'items:view': ['superadmin', 'admin', 'user', 'viewer'],
  'items:edit': ['superadmin', 'admin'],
  'salaries:enter': ['superadmin', 'admin'],
  'reports:view': ['superadmin', 'admin'],
  'finance:view': ['superadmin', 'admin'],
  'exports:create': ['superadmin', 'admin'],
  'students:view': ['superadmin', 'admin', 'user', 'viewer'],
  'students:edit': ['superadmin', 'admin', 'user'],
  'companies:edit': ['superadmin', 'admin'],
  'settings:edit': ['superadmin', 'admin'],
  'other-invoices:view': ['superadmin', 'admin', 'user', 'viewer'],
  'other-invoices:create': ['superadmin', 'admin', 'user'],
  'other-invoices:void': ['superadmin', 'admin'],
  'other-invoices:settings': ['superadmin', 'admin'],
};

export const COMPANY_SCOPED_PERMISSIONS = [
  'students:view', 'students:edit', 'sales:create', 'sales:edit', 'sales:void',
] as const;

export const SYSTEM_PROTECTED_PERMISSION_KEYS = ['users:manage'] as const;
export const SYSTEM_PROTECTED_PERMISSIONS = new Set<string>(SYSTEM_PROTECTED_PERMISSION_KEYS);
