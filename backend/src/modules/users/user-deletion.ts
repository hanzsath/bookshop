export const USER_DELETION_CONFLICT_MESSAGE =
  'This account is linked to historical business or audit records and cannot be deleted. Deactivate the account instead; its records will be preserved.';

export interface UserDeletionReferences {
  salesCreated: number;
  salesVoided: number;
  payments: number;
  stockMovements: number;
  salaryEntries: number;
  expenses: number;
  settingsUpdated: number;
  auditLogs: number;
  attendanceMarked: number;
  otherInvoicesCreated: number;
  otherInvoicesVoided: number;
}

export interface UserDeletionReferenceClient {
  sale: { count(args: unknown): Promise<number> };
  payment: { count(args: unknown): Promise<number> };
  stockMovement: { count(args: unknown): Promise<number> };
  salaryEntry: { count(args: unknown): Promise<number> };
  expense: { count(args: unknown): Promise<number> };
  appSetting: { count(args: unknown): Promise<number> };
  auditLog: { count(args: unknown): Promise<number> };
  employeeAttendance: { count(args: unknown): Promise<number> };
  otherInvoice: { count(args: unknown): Promise<number> };
}

export interface UserDeletionClient extends UserDeletionReferenceClient {
  user: { delete(args: { where: { id: string } }): Promise<unknown> };
}

export async function countUserDeletionReferences(
  client: UserDeletionReferenceClient,
  userId: string,
): Promise<UserDeletionReferences> {
  const [
    salesCreated,
    salesVoided,
    payments,
    stockMovements,
    salaryEntries,
    expenses,
    settingsUpdated,
    auditLogs,
    attendanceMarked,
    otherInvoicesCreated,
    otherInvoicesVoided,
  ] = await Promise.all([
    client.sale.count({ where: { createdBy: userId } }),
    client.sale.count({ where: { voidedBy: userId } }),
    client.payment.count({ where: { receivedBy: userId } }),
    client.stockMovement.count({ where: { createdBy: userId } }),
    client.salaryEntry.count({ where: { enteredBy: userId } }),
    client.expense.count({ where: { enteredBy: userId } }),
    client.appSetting.count({ where: { updatedBy: userId } }),
    client.auditLog.count({ where: { userId } }),
    client.employeeAttendance.count({ where: { markedBy: userId } }),
    client.otherInvoice.count({ where: { createdBy: userId } }),
    client.otherInvoice.count({ where: { voidedBy: userId } }),
  ]);

  return {
    salesCreated,
    salesVoided,
    payments,
    stockMovements,
    salaryEntries,
    expenses,
    settingsUpdated,
    auditLogs,
    attendanceMarked,
    otherInvoicesCreated,
    otherInvoicesVoided,
  };
}

export function userHasDeletionReferences(references: UserDeletionReferences): boolean {
  return Object.values(references).some((count) => count > 0);
}

export function assertUserCanBeDeleted(input: {
  roleName: string;
  isActive: boolean;
  remainingActiveSuperadmins: number;
  references: UserDeletionReferences;
}): void {
  if (input.roleName === 'superadmin' && input.isActive && input.remainingActiveSuperadmins === 0) {
    throw Object.assign(new Error('Cannot delete the last active superadmin'), { status: 409 });
  }
  if (userHasDeletionReferences(input.references)) {
    throw Object.assign(new Error(USER_DELETION_CONFLICT_MESSAGE), {
      status: 409,
      details: input.references,
    });
  }
}

export async function deleteUserIfUnreferenced(
  client: UserDeletionClient,
  userId: string,
  account: { roleName: string; isActive: boolean; remainingActiveSuperadmins: number },
): Promise<UserDeletionReferences> {
  const references = await countUserDeletionReferences(client, userId);
  assertUserCanBeDeleted({ ...account, references });
  await client.user.delete({ where: { id: userId } });
  return references;
}

export function isPrismaForeignKeyConflict(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error
    && (error as { code?: unknown }).code === 'P2003');
}

export function getUserDeletionConflictResponse(error: unknown): {
  status: 409;
  body: { error: string; details?: unknown };
} | null {
  if (isPrismaForeignKeyConflict(error)) {
    return { status: 409, body: { error: USER_DELETION_CONFLICT_MESSAGE } };
  }
  if (!error || typeof error !== 'object' || !('status' in error)
    || (error as { status?: unknown }).status !== 409) {
    return null;
  }
  const failure = error as { message?: unknown; details?: unknown };
  return {
    status: 409,
    body: {
      error: typeof failure.message === 'string' ? failure.message : USER_DELETION_CONFLICT_MESSAGE,
      ...(failure.details ? { details: failure.details } : {}),
    },
  };
}
