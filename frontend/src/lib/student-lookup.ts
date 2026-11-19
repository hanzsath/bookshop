export interface StudentLookupMatch {
  id: string;
  studentNumber: string;
  fullName: string;
  barcode: string | null;
}

/** Selection is always by the clicked student's ID, never by barcode alone. */
export function selectStudentLookupMatch<T extends StudentLookupMatch>(
  matches: readonly T[],
  studentId: string,
): T | null {
  return matches.find((student) => student.id === studentId) ?? null;
}
