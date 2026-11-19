type StudentNumberLookup = {
  student: {
    findFirst(args: {
      where: { companyId: string; studentNumber: string; NOT?: { id: string } };
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
};

export function findStudentNumberConflict(
  store: StudentNumberLookup,
  input: { companyId: string; studentNumber: string; excludeStudentId?: string },
) {
  return store.student.findFirst({
    where: {
      companyId: input.companyId,
      studentNumber: input.studentNumber,
      ...(input.excludeStudentId ? { NOT: { id: input.excludeStudentId } } : {}),
    },
    select: { id: true },
  });
}
