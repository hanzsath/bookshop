import type { Company } from './company';

export interface BillingCompanyConfirmation {
  companyId: string;
  userId: string;
  activeRevision: number;
}

export function isEligibleBillingCompany(company: Company): boolean {
  return company.isActive && Boolean(company.permissions?.includes('sales:create'));
}

export function isBillingCompanyConfirmationCurrent(input: {
  confirmation: BillingCompanyConfirmation | null;
  userId: string | null | undefined;
  activeCompanyId: string | null | undefined;
  activeRevision: number;
  eligibleCompanies: readonly Company[];
}): boolean {
  const { confirmation, userId, activeCompanyId, activeRevision, eligibleCompanies } = input;
  return Boolean(
    confirmation && userId && confirmation.userId === userId &&
    confirmation.companyId === activeCompanyId &&
    confirmation.activeRevision === activeRevision &&
    eligibleCompanies.some((company) => company.id === activeCompanyId),
  );
}
