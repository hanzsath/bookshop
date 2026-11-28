export interface EmployeeSortRecord {
  id: string;
  employeeNumber?: string | null;
  fullName: string;
}

const employeeNumberCollator = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

const fallbackTextCollator = new Intl.Collator('en', {
  numeric: false,
  sensitivity: 'variant',
});

function numberIsMissing(value: string | null | undefined): boolean {
  return typeof value !== 'string' || value.trim().length === 0;
}

export function sortEmployeesByNumber<T extends EmployeeSortRecord>(employees: readonly T[]): T[] {
  return [...employees].sort((left, right) => {
    const leftMissing = numberIsMissing(left.employeeNumber);
    const rightMissing = numberIsMissing(right.employeeNumber);
    if (leftMissing !== rightMissing) return leftMissing ? 1 : -1;

    if (!leftMissing && !rightMissing) {
      const naturalOrder = employeeNumberCollator.compare(left.employeeNumber!, right.employeeNumber!);
      if (naturalOrder !== 0) return naturalOrder;

      // Keep equivalent numeric forms, such as 02 and 2, deterministic without
      // changing the identifier that is displayed or stored.
      const exactTextOrder = fallbackTextCollator.compare(left.employeeNumber!, right.employeeNumber!);
      if (exactTextOrder !== 0) return exactTextOrder;
    }

    const nameOrder = employeeNumberCollator.compare(left.fullName, right.fullName);
    return nameOrder || left.id.localeCompare(right.id);
  });
}
