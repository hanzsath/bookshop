export function getStudentDisplayName(
  fullName?: string | null,
): string {
  return fullName?.trim() || 'No name recorded';
}
