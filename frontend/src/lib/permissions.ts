import type { AuthUser } from './auth';

export type Permission =
  | 'other-invoices:view'
  | 'other-invoices:create'
  | 'other-invoices:void'
  | 'other-invoices:settings'
  | 'items:edit'
  | 'items:view'
  | 'stock:adjust'
  | 'reports:view'
  | 'finance:view'
  | 'exports:create'
  | 'salaries:enter'
  | 'audit:view'
  | 'companies:edit'
  | 'settings:edit'
  | 'users:manage';

export function hasPermission(
  user: Pick<AuthUser, 'permissions'> | null | undefined,
  permission: Permission,
): boolean {
  return user?.permissions?.includes(permission) ?? false;
}
