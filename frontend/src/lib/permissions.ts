import type { AuthUser } from './auth';

export type Permission =
  | 'other-invoices:view'
  | 'other-invoices:create'
  | 'other-invoices:void'
  | 'other-invoices:settings'
  | 'sales:edit'
  | 'items:edit'
  | 'stock:adjust';

const ROLE_PERMISSIONS: Record<Permission, readonly AuthUser['role'][]> = {
  'other-invoices:view': ['superadmin', 'admin', 'user', 'viewer'],
  'other-invoices:create': ['superadmin', 'admin', 'user'],
  'other-invoices:void': ['superadmin', 'admin'],
  'other-invoices:settings': ['superadmin', 'admin'],
  'sales:edit': ['superadmin', 'admin', 'user'],
  'items:edit': ['superadmin', 'admin'],
  'stock:adjust': ['superadmin', 'admin', 'user'],
};

export function hasPermission(
  user: Pick<AuthUser, 'role'> | null | undefined,
  permission: Permission,
): boolean {
  return Boolean(user && ROLE_PERMISSIONS[permission].includes(user.role));
}