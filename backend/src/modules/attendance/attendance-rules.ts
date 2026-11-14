import { z } from 'zod';

export const AttendanceStatusSchema = z.enum([
  'FULL_DAY',
  'HALF_DAY',
  'GARMENT_DAY',
  'ABSENT',
]);

export function summarizeAttendance(
  records: { status: string }[],
  daysInMonth: number,
) {
  const fullDays = records.filter((record) => record.status === 'FULL_DAY').length;
  const halfDays = records.filter((record) => record.status === 'HALF_DAY').length;
  const garmentDays = records.filter((record) => record.status === 'GARMENT_DAY').length;
  const absentDays = records.filter((record) => record.status === 'ABSENT').length;
  const recordedDays = records.length;

  return {
    fullDays,
    halfDays,
    garmentDays,
    absentDays,
    recordedDays,
    unrecordedDays: daysInMonth - recordedDays,
  };
}
