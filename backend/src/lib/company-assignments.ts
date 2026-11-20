type AssignmentResult = { count: number };

interface CompanyAssignmentTransaction {
  company: {
    findMany(args: { where: { isActive: true }; select: { id: true } }): Promise<Array<{ id: string }>>;
  };
  user: {
    findMany(args: { where: { isActive: true }; select: { id: true } }): Promise<Array<{ id: string }>>;
  };
  userCompany: {
    createMany(args: {
      data: Array<{ userId: string; companyId: string }>;
      skipDuplicates: true;
    }): Promise<AssignmentResult>;
  };
}

/** Assign a newly created user to every active company inside the caller's transaction. */
export async function assignUserToActiveCompanies(
  tx: CompanyAssignmentTransaction,
  userId: string,
): Promise<void> {
  const activeCompanies = await tx.company.findMany({
    where: { isActive: true },
    select: { id: true },
  });

  if (activeCompanies.length === 0) return;

  await tx.userCompany.createMany({
    data: activeCompanies.map(({ id: companyId }) => ({ userId, companyId })),
    skipDuplicates: true,
  });
}

/** Assign a newly created company to every active user inside the caller's transaction. */
export async function assignActiveUsersToCompany(
  tx: CompanyAssignmentTransaction,
  companyId: string,
): Promise<void> {
  const activeUsers = await tx.user.findMany({
    where: { isActive: true },
    select: { id: true },
  });

  if (activeUsers.length === 0) return;

  await tx.userCompany.createMany({
    data: activeUsers.map(({ id: userId }) => ({ userId, companyId })),
    skipDuplicates: true,
  });
}
