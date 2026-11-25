import type { AuthUser } from '../lib/auth';

export function canShowCompletedSalesValue(user: Pick<AuthUser, 'role' | 'permissions'> | null): boolean {
  return user?.role !== 'user' && (user?.permissions.includes('finance:view') ?? false);
}
