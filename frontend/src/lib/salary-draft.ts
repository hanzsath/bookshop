export type SalaryDraftStatus = 'unpaid' | 'paid' | 'cancelled';

export function resolveGarmentDaysDraft(
  savedGarmentDays: number | null | undefined,
  attendanceGarmentDays: number,
  status: SalaryDraftStatus,
): number {
  if (
    status !== 'paid' &&
    attendanceGarmentDays > 0 &&
    (savedGarmentDays === undefined || savedGarmentDays === null || savedGarmentDays === 0)
  ) {
    return attendanceGarmentDays;
  }

  return savedGarmentDays ?? 0;
}
