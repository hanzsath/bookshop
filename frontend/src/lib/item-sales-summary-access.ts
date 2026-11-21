export const ITEM_SALES_SUMMARY_ROLES = ['superadmin', 'admin'] as const;

export function isAdminOrSuperadminRole(role: unknown): boolean {
  return role === 'superadmin' || role === 'admin';
}

export function roleAllowed(role: unknown, allowedRoles?: readonly string[]): boolean {
  return !allowedRoles || (typeof role === 'string' && allowedRoles.includes(role));
}
